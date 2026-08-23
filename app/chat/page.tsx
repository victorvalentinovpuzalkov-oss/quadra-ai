import { Suspense } from "react";
import ChatView from "../../components/ChatView";

export const metadata = {
  title: "Chat — Quadra AI",
};

export default function ChatPage() {
  return (
    <Suspense fallback={<div className="page">Caricamento della chat…</div>}>
      <ChatView />
    </Suspense>
  );
}
