import type { Metadata } from "next";
import Link from "next/link";
import Footer from "@/components/Footer";
import PandaGame from "@/components/panda/PandaGame";

export const metadata: Metadata = {
  title: "まんぷくパンダ坂 — 食べて転がるアクションゲーム | LePandaIvre",
  description:
    "坂を転がるパンダを操作して、笹を食べて大きくなろう。大きければ岩を砕けるけど、太りすぎると生け垣のすき間を通れない。サイズ管理がカギのブラウザアクションゲームです。",
};

export default function PandaPage() {
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-line bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3">
          <Link href="/" className="text-base font-bold">
            🐼 LePandaIvre
          </Link>
          <Link href="/" className="text-sm font-semibold text-accent">
            トップへ戻る
          </Link>
        </div>
      </header>
      <main className="min-h-[70vh]">
        <PandaGame />
      </main>
      <Footer />
    </>
  );
}
