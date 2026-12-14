import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "../db";
import { ApiError } from "../http";
import { catalog, toCandidate, toCard, type RecipeCard } from "../catalog";
import { passesHardFilters } from "@/domain/recommend";
import { userContext } from "./context";

export interface Family {
  id: number; name: string; ownerId: number; isOwner: boolean;
  members: { userId: number; firstName: string; role: string; sharePreferences: boolean; allergens: string[] | null }[];
}

export async function getFamily(userId: number): Promise<Family | null> {
  const sql = db();
  const [h] = await sql<{ id: number; name: string; owner_id: number }[]>`select h.id, h.name, h.owner_id from households h join household_members m on m.household_id = h.id where m.user_id = ${userId}`;
  if (!h) return null;
  const members = await sql<{ user_id: number; first_name: string; role: string; share_preferences: boolean; allergens: string[] }[]>`
    select m.user_id, u.first_name, m.role, m.share_preferences, p.allergens from household_members m join users u on u.id = m.user_id
    left join user_preferences p on p.user_id = m.user_id where m.household_id = ${h.id} order by m.joined_at`;
  return {
    id: h.id, name: h.name, ownerId: h.owner_id, isOwner: h.owner_id === userId,
    // Приватность: аллергии участника видны семье, только если он разрешил делиться предпочтениями.
    members: members.map((m) => ({ userId: m.user_id, firstName: m.first_name, role: m.role, sharePreferences: m.share_preferences, allergens: m.user_id === userId || m.share_preferences ? m.allergens ?? [] : null })),
  };
}

/** Создаёт семью и переносит личные холодильник, список и меню в общие. */
export async function createFamily(userId: number, name: string): Promise<Family> {
  const sql = db();
  if (await getFamily(userId)) throw new ApiError(409, "Вы уже состоите в семье");
  await sql.begin(async (tx) => {
    const [h] = await tx<{ id: number }[]>`insert into households (name, owner_id) values (${name}, ${userId}) returning id`;
    await tx`insert into household_members (household_id, user_id, role, share_preferences) values (${h!.id}, ${userId}, 'owner', true)`;
    await tx`update pantry_items set household_id = ${h!.id}, owner_user_id = null where owner_user_id = ${userId}`;
    await tx`update shopping_lists set household_id = ${h!.id}, owner_user_id = null where owner_user_id = ${userId}`;
    await tx`update meal_plans set household_id = ${h!.id}, owner_user_id = null where owner_user_id = ${userId}`;
  });
  return (await getFamily(userId))!;
}

export async function createInvite(userId: number): Promise<{ token: string; expiresAt: string }> {
  const f = await getFamily(userId);
  if (!f) throw new ApiError(404, "Сначала создайте семью");
  if (f.members.length >= 10) throw new ApiError(422, "В семье может быть до 10 участников");
  const token = randomBytes(12).toString("base64url");
  const [r] = await db()<{ expires_at: Date }[]>`insert into household_invites (household_id, token, created_by, expires_at) values (${f.id}, ${token}, ${userId}, now() + interval '7 days') returning expires_at`;
  return { token, expiresAt: r!.expires_at.toISOString() };
}

export async function joinFamily(userId: number, token: string): Promise<Family> {
  const sql = db();
  await sql.begin(async (tx) => {
    const [inv] = await tx<{ id: number; household_id: number }[]>`select id, household_id from household_invites where token = ${token} and used_at is null and expires_at > now() for update`;
    if (!inv) throw new ApiError(404, "Приглашение недействительно или истекло");
    const [already] = await tx`select 1 from household_members where user_id = ${userId}`;
    if (already) throw new ApiError(409, "Вы уже состоите в семье. Сначала выйдите из неё.");
    await tx`insert into household_members (household_id, user_id) values (${inv.household_id}, ${userId})`;
    await tx`update household_invites set used_by = ${userId}, used_at = now() where id = ${inv.id}`;
  });
  return (await getFamily(userId))!;
}

/** Выход из семьи. Личные данные не копируются обратно — общие остаются у семьи. Владелец может выйти, только если он один. */
export async function leaveFamily(userId: number): Promise<void> {
  const f = await getFamily(userId);
  if (!f) return;
  const sql = db();
  if (f.isOwner && f.members.length > 1) throw new ApiError(422, "Передайте права владельца или удалите участников, прежде чем выйти");
  if (f.isOwner) await sql`delete from households where id = ${f.id}`;
  else await sql`delete from household_members where user_id = ${userId}`;
}

export async function removeMember(ownerId: number, memberId: number): Promise<void> {
  const f = await getFamily(ownerId);
  if (!f?.isOwner) throw new ApiError(403, "Только владелец может удалять участников");
  if (memberId === ownerId) throw new ApiError(422, "Нельзя удалить себя");
  await db()`delete from household_members where household_id = ${f.id} and user_id = ${memberId}`;
}

export async function setSharePreferences(userId: number, share: boolean): Promise<void> {
  await db()`update household_members set share_preferences = ${share} where user_id = ${userId}`;
}

/** Голосование «Что будем есть?» на сегодня. */
export async function vote(userId: number, recipeId: number, value: 1 | -1, date: string): Promise<void> {
  const f = await getFamily(userId);
  if (!f) throw new ApiError(404, "Вы не в семье");
  await db()`insert into household_votes (household_id, user_id, vote_date, recipe_id, value) values (${f.id}, ${userId}, ${date}, ${recipeId}, ${value})
    on conflict (household_id, user_id, vote_date, recipe_id) do update set value = excluded.value, created_at = now()`;
}

/** Кандидаты для голосования: блюда, подходящие всем участникам (аллергии — жёсткий фильтр для каждого). */
export async function voteCandidates(userId: number, date: string, limit = 12): Promise<{ cards: (RecipeCard & { myVote: number | null })[]; matches: (RecipeCard & { likes: number })[]; members: number }> {
  const f = await getFamily(userId);
  if (!f) throw new ApiError(404, "Вы не в семье");
  const c = await catalog();
  const ctxs = await Promise.all(f.members.map((m) => userContext(m.userId)));
  const eligible = c.recipes.filter((r) => { const cand = toCandidate(r); return ctxs.every((ctx) => passesHardFilters(cand, ctx)); })
    .filter((r) => ["lunch", "dinner", "soups", "salads"].includes(r.category));
  const votes = await db()<{ recipe_id: number; user_id: number; value: number }[]>`select recipe_id, user_id, value from household_votes where household_id = ${f.id} and vote_date = ${date}`;
  const my = new Map(votes.filter((v) => v.user_id === userId).map((v) => [v.recipe_id, v.value]));
  // Детерминированный порядок на день, чтобы все участники видели одинаковых кандидатов.
  const dayHash = [...date].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, f.id);
  const ordered = [...eligible].sort((a, b) => ((a.id * 2654435761 + dayHash) >>> 0) % 1000 - ((b.id * 2654435761 + dayHash) >>> 0) % 1000);
  const likes = new Map<number, number>();
  for (const v of votes) if (v.value > 0) likes.set(v.recipe_id, (likes.get(v.recipe_id) ?? 0) + 1);
  const matches = [...likes].filter(([, n]) => n === f.members.length).map(([id, n]) => ({ ...toCard(c.byId.get(id)!), likes: n })).filter((m) => m.id);
  return { cards: ordered.slice(0, limit).map((r) => ({ ...toCard(r), myVote: my.get(r.id) ?? null })), matches, members: f.members.length };
}
