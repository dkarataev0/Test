"use client";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BackLink } from "@/components/back-button";
import { useMe } from "@/components/providers";
import { PreferencesForm, type Prefs } from "@/components/preferences-form";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { patch } from "@/lib/api";
import { haptic } from "@/lib/telegram";

export default function PreferencesPage() {
  const me = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const [prefs, setPrefs] = useState<Prefs>(me.preferences);
  const save = useMutation({
    mutationFn: () => patch("/me/preferences", prefs),
    onSuccess: () => { haptic.success(); toast.ok("Сохранено"); void qc.invalidateQueries(); },
    onError: (e) => toast.error(e),
  });
  return (
    <div className="pt-safe px-4">
      <div className="flex items-center gap-3 pt-4"><BackLink fallback="/profile" /><h1 className="text-2xl font-semibold">Предпочтения</h1></div>
      <PreferencesForm value={prefs} onChange={setPrefs} />
      <Button block size="lg" className="my-6" loading={save.isPending} onClick={() => save.mutate()}>Сохранить</Button>
    </div>
  );
}
