import { body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { addItemSchema, addItems, clearChecked, getList } from "@/server/repo/shopping";
import { track } from "@/server/repo/activity";

export const GET = handler(async (req) => getList((await requireUser(req)).id));

export const POST = handler(async (req) => {
  const u = await requireUser(req);
  const input = await body(req, addItemSchema);
  const added = await addItems(u.id, input);
  await track(u.id, "list_added", { kind: input.kind, added });
  return getList(u.id);
});

export const DELETE = handler(async (req) => {
  const u = await requireUser(req);
  await clearChecked(u.id);
  return getList(u.id);
});
