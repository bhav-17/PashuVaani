import { RemindersBoard } from "@/components/RemindersBoard";

export default function RemindersPage() {
  return (
    <div className="page-enter mx-auto max-w-[1320px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <header className="border-b border-[var(--border-hairline)] pb-6">
        <p className="meta-label">Care &amp; reminders</p>
        <h1 className="display-page mt-1">Care schedule</h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--ink-secondary)]">
          Organized by urgency so overdue visits, vaccinations, and deworming
          stay visible before morning rounds.
        </p>
      </header>

      <RemindersBoard />
    </div>
  );
}
