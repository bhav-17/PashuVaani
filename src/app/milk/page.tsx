"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {ArrowLeft,Mic,Droplets} from "lucide-react";
import {formatLongDate} from "@/lib/dates";
import {formatLitres} from "@/lib/format";
import {useAppLanguage} from "@/lib/app-language";
import type {MilkRecord} from "@/types/animal";
interface ResponseData{summary:{todayTotal:number;totalAllTime:number;recordedDays:number;averagePerRecordedDay:number|null};records:MilkRecord[];}
export default function MilkRecordsPage(){
 const {t}=useAppLanguage();
 const [data,setData]=useState<ResponseData|null>(null);const [error,setError]=useState<string|null>(null);const [loading,setLoading]=useState(true);
 useEffect(()=>{let live=true;fetch("/api/milk?days=90",{cache:"no-store"}).then(async r=>{if(!r.ok)throw new Error(t("Could not load milk records."));return await r.json() as ResponseData;}).then(d=>{if(live)setData(d);}).catch(e=>{if(live)setError(e instanceof Error?e.message:"Something went wrong.");}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[]);
 return <div className="page-enter mx-auto max-w-5xl space-y-7 px-4 py-8 sm:px-6 sm:py-10">
  <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="meta-label">{t("Your dairy ledger")}</p><h1 className="display-page mt-1">{t("Milk records")}</h1><p className="mt-2 text-sm text-[var(--ink-secondary)]">{t("Every entry saved by speaking, in one simple history.")}</p></div><Link href="/assistant" className="pv-btn-primary"><Mic className="h-4 w-4"/>{t("Record by voice")}</Link></header>
  {loading?<div className="h-48 animate-pulse rounded-2xl bg-[var(--surface-raised)]"/>:error||!data?<div className="pv-card p-6 text-sm text-[var(--ink-secondary)]">{error??"No records available."}</div>:<>
   <section className="grid gap-3 sm:grid-cols-3"><Metric label={t("Today")} value={`${formatLitres(data.summary.todayTotal)} L`}/><Metric label={t("Total recorded")} value={`${formatLitres(data.summary.totalAllTime)} L`}/><Metric label={t("Average per recorded day")} value={data.summary.averagePerRecordedDay===null?"—":`${formatLitres(data.summary.averagePerRecordedDay)} L`}/></section>
   <section className="pv-card overflow-hidden"><div className="flex items-center gap-2 border-b border-[var(--border-hairline)] p-5"><Droplets className="h-5 w-5 text-[var(--accent)]"/><div><h2 className="font-semibold">{t("Saved entries")}</h2><p className="text-xs text-[var(--ink-muted)]">{data.records.length} {t("records")} · {data.summary.recordedDays} {t("recorded days")}</p></div></div>
    {data.records.length===0?<div className="p-10 text-center"><p className="text-sm text-[var(--ink-secondary)]">{t("Your milk history will appear here.")}</p><Link href="/assistant" className="pv-btn-primary mt-4 inline-flex"><Mic className="h-4 w-4"/>{t("Speak your first entry")}</Link></div>:<div className="divide-y divide-[var(--border-hairline)]">{data.records.map(r=><div key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><p className="font-medium">{r.animalName??`Animal #${r.animalId}`}</p><p className="mt-0.5 text-xs text-[var(--ink-muted)]">{formatLongDate(r.recordDate)}{r.notes?` · ${r.notes}`:""}</p></div><p className="text-lg font-semibold tabular-nums">{formatLitres(r.quantityLitres)} <span className="text-xs font-normal text-[var(--ink-muted)]">{t("litres")}</span></p></div>)}</div>}
   </section>
  </>}
  <Link href="/" className="inline-flex items-center gap-2 text-sm text-[var(--ink-secondary)]"><ArrowLeft className="h-4 w-4"/>{t("Back to home")}</Link>
 </div>;
}
function Metric({label,value}:{label:string;value:string}){return <div className="pv-card p-5"><p className="text-xs text-[var(--ink-muted)]">{label}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p></div>;}
