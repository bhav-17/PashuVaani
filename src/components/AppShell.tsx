"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Mic, PawPrint, BookOpen } from "lucide-react";
const PRIMARY_NAV=[{href:"/animals",label:"Animals"},{href:"/milk",label:"Records"}];
function active(path:string,href:string){return path===href||path.startsWith(href+"/");}
export function AppShell({children}:{children:React.ReactNode}){
 const path=usePathname(); const voice=path==="/assistant";
 return <div className="min-h-[100dvh] flex flex-col bg-[var(--bg-page)] text-[var(--ink-primary)]">
  <a href="#main-content" className="skip-link">Skip to main content</a>
  <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--bg-page)]/95 backdrop-blur-sm"><div className="mx-auto flex h-16 max-w-[1120px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
   <Link href="/" className="flex items-center gap-3"><Image src="/images/pashuvaani-logo-icon.png" alt="" aria-hidden="true" width={36} height={36} priority className="h-9 w-9 rounded-full object-cover"/><span className="text-[17px] font-semibold">PashuVaani</span></Link>
   <nav aria-label="Primary" className="hidden sm:flex items-center gap-1">{PRIMARY_NAV.map(item=><Link key={item.href} href={item.href} aria-current={active(path,item.href)?"page":undefined} className={`rounded-lg px-3 py-2 text-sm ${active(path,item.href)?"bg-[var(--surface-raised)] font-medium":"text-[var(--ink-secondary)]"}`}>{item.label}</Link>)}</nav>
   <Link href="/assistant" aria-current={voice?"page":undefined} className={`inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold ${voice?"bg-[var(--accent-hover)]":"bg-[var(--accent)]"} text-[var(--accent-ink)]`}><Mic className="h-4 w-4"/>Speak</Link>
  </div></header>
  <main id="main-content" className="flex-1 pb-24 sm:pb-8">{children}</main>
  <footer className="hidden border-t border-[var(--border-hairline)] px-8 py-5 text-center text-xs text-[var(--ink-muted)] sm:block">A voice-first dairy record book · Speak naturally. Your records stay yours.</footer>
  <nav aria-label="Mobile" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t border-[var(--border-hairline)] bg-[var(--surface)]/95 pb-[env(safe-area-inset-bottom)] sm:hidden">
   <MobileTab href="/animals" label="Animals" active={active(path,"/animals")} icon={<PawPrint className="h-4 w-4"/>}/>
   <MobileTab href="/assistant" label="Speak" active={voice} icon={<Mic className="h-5 w-5"/>}/>
   <MobileTab href="/milk" label="Records" active={active(path,"/milk")} icon={<BookOpen className="h-4 w-4"/>}/>
  </nav>
 </div>;
}
function MobileTab({href,label,active,icon}:{href:string;label:string;active:boolean;icon:React.ReactNode}){return <Link href={href} aria-current={active?"page":undefined} className={`flex min-h-14 flex-col items-center justify-center gap-1 text-xs ${active?"font-semibold text-[var(--accent)]":"text-[var(--ink-muted)]"}`}>{icon}{label}</Link>;}
