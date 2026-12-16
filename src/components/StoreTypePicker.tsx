"use client";
import { Fragment, useState } from "react";
import CategoryIcon from "@/components/CategoryIcon";
import { STORE_GROUPS, REQUEST_STORE_GROUPS, storeGroupOf } from "@/lib/storeCategories";

// «Uşaq», «usaq» və «UŞAQ» axtarışda eyni sayılır.
const FOLD: Record<string, string> = { ə: "e", ı: "i", ö: "o", ü: "u", ş: "s", ç: "c", ğ: "g" };
const fold = (s: string) => s.toLocaleLowerCase("az").replace(/[əıöüşçğ]/g, (c) => FOLD[c]).trim();

const chip = (on: boolean) => `rounded-full min-h-9 px-3 py-1 inline-flex items-center gap-1.5 text-left text-xs sm:text-sm font-semibold border transition disabled:opacity-40 ${on
  ? "border-transparent text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)]"
  : "border-card-border bg-input-bg/40 text-foreground/80 hover:border-[var(--brand-from)]"}`;

/**
 * Mağaza tiplərini əl ilə seçmək: qrupa toxun → konkret tipləri işarələ (və ya ad ilə axtar).
 *  - `max` — ən çox neçə tip (sorğu forması);
 *  - `whole` — «qrupun hamısı» seçilə bilər (mağaza öz sahəsini qeyd edəndə);
 *  - `all` — tipi olmayan qruplar da (əmlak, xidmət…) göstərilir.
 */
export default function StoreTypePicker({ value, onChange, max, whole = false, all = false, label }: {
  value: string[]; onChange: (v: string[]) => void; max?: number; whole?: boolean; all?: boolean; label: string;
}) {
  const [open, setOpen] = useState("");
  const [q, setQ] = useState("");
  const groups = all ? STORE_GROUPS : REQUEST_STORE_GROUPS;
  const full = !!max && value.length >= max;
  const query = fold(q);
  const hits = query.length < 2 ? [] : groups.flatMap((g) => (g.types.length ? g.types : [g.name]).filter((t) => fold(`${t} ${g.name}`).includes(query)));
  const isOn = (t: string) => value.includes(t) || value.includes(storeGroupOf(t));

  const toggle = (t: string) => {
    const group = storeGroupOf(t);
    if (value.includes(t)) onChange(value.filter((x) => x !== t));
    // Qrup bütöv seçilmişdi, bir tip çıxarılır → qalan tiplər ayrıca seçilmiş olur.
    else if (value.includes(group)) onChange([...value.filter((x) => x !== group), ...(STORE_GROUPS.find((g) => g.name === group)?.types || []).filter((x) => x !== t)]);
    else if (!full) onChange([...value, t]);
  };
  const toggleWhole = (g: string) => onChange(value.includes(g) ? value.filter((x) => x !== g) : [...value.filter((x) => storeGroupOf(x) !== g), g]);
  const typeChip = (t: string) => (
    <button key={t} type="button" aria-pressed={isOn(t)} disabled={full && !isOn(t)} onClick={() => toggle(t)} className={chip(isOn(t))}>{isOn(t) ? "✓ " : ""}{t}</button>
  );

  return (
    <div role="group" aria-label={label}>
      {value.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="Seçilənlər">
          {value.map((t) => (
            <li key={t}>
              <button type="button" onClick={() => onChange(value.filter((x) => x !== t))} aria-label={`${t} — seçimdən çıxar`} className={chip(true)}>
                <CategoryIcon name={storeGroupOf(t)} className="w-4 h-4 shrink-0" />{t}{groups.some((g) => g.name === t && g.types.length) ? " — hamısı" : ""}<span aria-hidden>✕</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} maxLength={40}
        placeholder="Mağaza tipini axtarın: telefon, mebel, santexnika…" aria-label="Mağaza tipini axtar"
        className="w-full h-10 px-3 rounded-xl border border-input-border bg-input-bg text-sm outline-none focus:border-[var(--brand-from)]" />
      {query.length >= 2 ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {hits.length ? hits.map(typeChip) : <p className="text-sm text-muted">Belə mağaza tipi tapılmadı — axtarışı silib qruplardan seçin.</p>}
        </div>
      ) : (
        // `dense`: açılan tiplər toxunulan qrupun düz altında tam sətir tutur, qalan qruplar boşluğu doldurur.
        <div className="mt-2 grid grid-flow-row-dense grid-cols-2 sm:grid-cols-3 gap-1.5">
            {groups.map((g) => {
              const n = value.filter((x) => storeGroupOf(x) === g.name).length;
              const single = !g.types.length;
              const on = single ? n > 0 : open === g.name;
              return (
                <Fragment key={g.name}>
                <button type="button" {...(single ? { "aria-pressed": on } : { "aria-expanded": on })} disabled={single && full && !on}
                  onClick={() => (single ? toggle(g.name) : setOpen(on ? "" : g.name))}
                  className={`min-h-11 px-2.5 py-1.5 rounded-xl border flex items-center gap-2 text-left text-xs sm:text-sm font-semibold leading-tight transition ${on || n ? "border-[var(--brand-from)] bg-[var(--brand-soft)] text-[var(--brand-to)]" : "border-card-border bg-card hover:border-[var(--brand-from)]"}`}>
                  <CategoryIcon name={g.name} className="w-5 h-5 shrink-0" />
                  <span className="min-w-0 flex-1">{g.name}</span>
                  {n > 0 && <span className="shrink-0 text-xs font-bold">{single || value.includes(g.name) ? "✓" : n}</span>}
                </button>
                {!single && on && (
                  <div className="col-span-full rounded-xl border border-[var(--brand-from)]/40 p-2.5">
                    <p className="text-xs font-bold text-muted">{g.name} — mağaza tipləri</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {whole && <button type="button" aria-pressed={value.includes(g.name)} onClick={() => toggleWhole(g.name)} className={chip(value.includes(g.name))}>{value.includes(g.name) ? "✓ " : ""}Hamısı</button>}
                      {g.types.map(typeChip)}
                    </div>
                  </div>
                )}
                </Fragment>
              );
            })}
        </div>
      )}
      {full && <p className="mt-2 text-xs text-muted">Ən çox {max} tip seçmək olar. Başqasını seçmək üçün birini çıxarın.</p>}
    </div>
  );
}
