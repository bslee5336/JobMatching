"use client";

import { useActionState } from "react";
import { proposeMeeting } from "@/app/actions/meetings";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { DURATIONS, MAX_SLOTS, ZONES, ZONE_SHORT, type Zone } from "@/lib/domain/schedule";
import { Alert, Field, Select, textareaCls } from "./form";
import { btn, inputCls } from "./ui";

/** 기관: 면접·상담 시간 제안 (1~3개) */
export function ProposeMeetingForm({ kind, id, defaultZone, dict }: { kind: "app" | "eng"; id: string; defaultZone: Zone; dict: Dictionary }) {
  const [state, action, pending] = useActionState(proposeMeeting, undefined);
  const t = dict.meetings;
  if (state?.ok) return <Alert tone="success">{t.proposed}</Alert>;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t.zone} hint={t.zoneHint}>
          <Select name="zone" options={ZONES.map((z) => ({ value: z, label: `${t.zones[z]} (${ZONE_SHORT[z]})` }))} defaultValue={defaultZone} />
        </Field>
        <Field label={t.duration}>
          <Select name="durationMin" options={DURATIONS.map((d) => ({ value: String(d), label: `${d} ${t.minutes}` }))} defaultValue="30" />
        </Field>
      </div>
      <Field label={t.slots} hint={t.slotsHint}>
        <div className="grid gap-2 sm:grid-cols-3">
          {Array.from({ length: MAX_SLOTS }, (_, i) => (
            <input key={i} type="datetime-local" name="slot" required={i === 0} aria-label={`${t.slot} ${i + 1}`} className={inputCls} />
          ))}
        </div>
      </Field>
      <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
        <Field label={t.mode}>
          <Select name="mode" options={(["ONLINE", "OFFLINE"] as const).map((m) => ({ value: m, label: t.modes[m] }))} defaultValue="ONLINE" />
        </Field>
        <Field label={t.location} hint={t.locationHint}>
          <input name="location" maxLength={300} placeholder="https://meet.google.com/…" className={inputCls} />
        </Field>
      </div>
      {kind === "app" && (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" name="interpreter" className="size-4 accent-brand-600" />
          {t.offerInterpreter}
        </label>
      )}
      <Field label={t.note}>
        <textarea name="note" maxLength={500} placeholder={t.notePh} className={`${textareaCls} min-h-20`} />
      </Field>
      {state?.error && <Alert tone="error">{t.errors[state.error]}</Alert>}
      <button disabled={pending} className={`${btn.base} ${btn.primary} ${btn.md}`}>
        {pending ? dict.common.loading : t.propose}
      </button>
    </form>
  );
}
