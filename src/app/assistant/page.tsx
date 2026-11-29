"use client";
import {Suspense,useEffect,useState} from "react";
import {useSearchParams} from "next/navigation";
import {VoiceAssistantPanel} from "@/components/VoiceAssistantPanel";
import {getAnimalPhotoUrl} from "@/lib/animal-media";
import {normalizeLanguageCode} from "@/lib/languages";
import type {Animal,LanguageCode} from "@/types/animal";
function AssistantContent(){
 const params=useSearchParams();const raw=params.get("animalId");const initial=raw&&/^\d+$/.test(raw)?Number(raw):null;
 const [animals,setAnimals]=useState<Animal[]>([]);const [selected,setSelected]=useState<number|null>(initial);const [language,setLanguage]=useState<LanguageCode>("hi");
 useEffect(()=>{let live=true;Promise.all([fetch("/api/animals",{cache:"no-store"}),fetch("/api/settings",{cache:"no-store"})]).then(async([a,s])=>{if(!live)return;if(a.ok){const d=await a.json() as {animals?:Animal[]};setAnimals(d.animals??[]);}if(s.ok){const d=await s.json() as {defaultLanguage?:LanguageCode};setLanguage(normalizeLanguageCode(d.defaultLanguage));}}).catch(()=>{});return()=>{live=false;};},[]);
 const animal=animals.find(a=>a.id===selected)??null;
 return <div className="page-enter mx-auto max-w-[1040px] space-y-6 px-4 py-8 sm:px-6 sm:py-10">
  <header className="space-y-3"><p className="meta-label">Your voice-powered dairy ledger</p><h1 className="display-page">{animal?`Speak about ${animal.name}`:"Just say what happened."}</h1><p className="max-w-2xl text-sm leading-relaxed text-[var(--ink-secondary)]">Record milk in seconds, then ask PashuVaani to recall what an animal produced yesterday or last week. Your words are understood locally and every change is confirmed before saving.</p></header>
  {animals.length>0&&<div className="flex flex-wrap items-center gap-2" role="group" aria-label="Choose an animal"><button type="button" aria-pressed={selected===null} onClick={()=>setSelected(null)} className={`rounded-full px-3 py-2 text-xs font-medium ${selected===null?"bg-[var(--accent)] text-[var(--accent-ink)]":"border border-[var(--border-control)]"}`}>Any animal</button>{animals.map(a=><button key={a.id} type="button" aria-pressed={selected===a.id} onClick={()=>setSelected(a.id)} className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium ${selected===a.id?"bg-[var(--accent)] text-[var(--accent-ink)]":"border border-[var(--border-control)]"}`}><img src={getAnimalPhotoUrl(a.photoUrl,a.species)} alt="" className="h-6 w-6 rounded-full object-cover"/>{a.name}</button>)}</div>}
  <VoiceAssistantPanel key={language} focusAnimal={animal} variant="immersive" initialLanguage={language}/>
  <section className="grid gap-4 border-t border-[var(--border-hairline)] pt-6 sm:grid-cols-2"><div><p className="text-sm font-medium">Your records, not guesses</p><p className="mt-1 text-xs text-[var(--ink-secondary)]">Answers come from saved entries and clearly say when no record exists.</p></div><div><p className="text-sm font-medium">You stay in control</p><p className="mt-1 text-xs text-[var(--ink-secondary)]">Check the animal, quantity and date before confirming a new milk entry.</p></div></section>
 </div>;
}
export default function AssistantPage(){return <Suspense fallback={<div className="mx-auto max-w-4xl px-4 py-10"><div className="h-[440px] animate-pulse rounded-2xl bg-[var(--surface-raised)]"/></div>}><AssistantContent/></Suspense>;}
