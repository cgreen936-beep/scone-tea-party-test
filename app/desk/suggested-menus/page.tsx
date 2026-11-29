import Link from "next/link";
import SuggestedMenusPanel from "@/app/suggested-menus-panel";

export default function SuggestedMenusPage() {
  return (
    <main className="min-h-full bg-[#f3eadc] px-4 py-6 text-[#2c241c] sm:px-6">
      <div className="mx-auto w-full max-w-6xl">
        <p className="text-xs font-semibold tracking-[0.16em] text-[#7d3044] uppercase">Scone Tea Party Ltd</p>
        <h1 className="mt-2 text-2xl font-semibold">Suggested menus</h1>
        <p className="mt-1 text-sm leading-6 text-[#5c5146]">
          Sarah can create, edit, and save mock menus for normal customers and corporate customers. Nothing on this page is sent to Wix.
        </p>
        <Link href="/" className="mt-2 inline-block text-sm font-semibold text-[#7d3044] underline">Back to the desk</Link>
        <SuggestedMenusPanel />
      </div>
    </main>
  );
}
