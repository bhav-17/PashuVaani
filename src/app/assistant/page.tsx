"use client";
import {Suspense,useEffect,useState} from "react";
import {useSearchParams} from "next/navigation";
import {VoiceAssistantPanel} from "@/components/VoiceAssistantPanel";
import {getAnimalPhotoUrl} from "@/lib/animal-media";
import {useAppLanguage} from "@/lib/app-language";
import type {Animal} from "@/types/animal";
function AssistantContent(){
 const {language,t}=useAppLanguage();
 const params=useSearchParams();const raw=params.get("animalId");const initial=raw&&/^\d+$/.test(raw)?Number(raw):null;
 const [animals,setAnimals]=useState<Animal[]>([]);const [selected,setSelected]=useState<number|null>(initial);
 useEffect(()=>{let live=true;fetch("/api/animals",{cache:"no-store"}).then(async(a)=>{if(!live)return;if(a.ok){const d=await a.json() as {animals?:Animal[]};setAnimals(d.animals??[]);}}).catch(()=>{});return()=>{live=false;};},[]);
 const animal=animals.find(a=>a.id===selected)??null;
 return <div className="page-enter mx-auto max-w-[1040px] space-y-6 px-4 py-8 sm:px-6 sm:py-10">
  <header className="space-y-3"><p className="meta-label">{t("Your voice-powered dairy ledger")}</p><h1 className="display-page">{animal?`Speak about ${animal.name}`:t("Just say what happened.")}</h1><p className="max-w-2xl text-sm leading-relaxed text-[var(--ink-secondary)]">{t("Record milk in seconds, then ask PashuVaani to recall what an animal produced yesterday or last week. Your words are understood locally and every change is confirmed before saving.")}</p></header>
  {animals.length>0&&<div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("Choose an animal")}><button type="button" aria-pressed={selected===null} onClick={()=>setSelected(null)} className={`rounded-full px-3 py-2 text-xs font-medium ${selected===null?"bg-[var(--accent)] text-[var(--accent-ink)]":"border border-[var(--border-control)]"}`}>{t("Any animal")}</button>{animals.map(a=><button key={a.id} type="button" aria-pressed={selected===a.id} onClick={()=>setSelected(a.id)} className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium ${selected===a.id?"bg-[var(--accent)] text-[var(--accent-ink)]":"border border-[var(--border-control)]"}`}><img src={getAnimalPhotoUrl(a.photoUrl,a.species)} alt="" className="h-6 w-6 rounded-full object-cover"/>{a.name}</button>)}</div>}
  <VoiceAssistantPanel key={language} focusAnimal={animal} variant="immersive" initialLanguage={language}/>
  <section className="grid gap-4 border-t border-[var(--border-hairline)] pt-6 sm:grid-cols-2"><div><p className="text-sm font-medium">{t("Your records, not guesses")}</p><p className="mt-1 text-xs text-[var(--ink-secondary)]">{t("Answers come from saved entries and clearly say when no record exists.")}</p></div><div><p className="text-sm font-medium">{t("You stay in control")}</p><p className="mt-1 text-xs text-[var(--ink-secondary)]">{t("Check the animal, quantity and date before confirming a new milk entry.")}</p></div></section>
 </div>;
}
export default function AssistantPage(){return <Suspense fallback={<div className="mx-auto max-w-4xl px-4 py-10"><div className="h-[440px] animate-pulse rounded-2xl bg-[var(--surface-raised)]"/></div>}><AssistantContent/></Suspense>;}
