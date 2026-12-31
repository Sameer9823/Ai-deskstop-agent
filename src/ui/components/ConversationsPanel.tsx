import { useState, useEffect } from "react";
import { Plus, MessageSquare, Edit2, Trash2, ChevronRight, Loader2 } from "lucide-react";
import {
  Button,
  Input,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ScrollArea,
  Separator,
  Badge,
  Label,
} from ".";
import { cn } from "@/shared/utils";

interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
}

interface ConversationsPanelProps {
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
}

export function ConversationsPanel({ activeConversationId, onSelectConversation, onNewConversation }: ConversationsPanelProps) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [error, setError] = useState<string | null>(null);

  const loadConversations = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await window.jarvis.conversations.list();
      if (result.success && result.conversations) {
        setConversations(result.conversations);
      } else {
        setError(result.error || "Failed to load conversations");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load conversations");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConversations();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || creating) return;
    setCreating(true);
    setError(null);
    try {
      const result = await window.jarvis.conversations.create(newTitle.trim());
      if (result.success && result.conversation) {
        setNewTitle("");
        await loadConversations();
        onSelectConversation(result.conversation.id);
      } else {
        setError(result.error || "Failed to create conversation");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create conversation");
    } finally {
      setCreating(false);
    }
  };

  const handleRename = async (id: string) => {
    if (!renameTitle.trim()) return;
    setError(null);
    try {
      const result = await window.jarvis.conversations.update(id, { title: renameTitle.trim() });
      if (result.success) {
        setRenamingId(null);
        await loadConversations();
      } else {
        setError(result.error || "Failed to rename conversation");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rename conversation");
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this conversation? This cannot be undone.")) return;
    setError(null);
    try {
      const result = await window.jarvis.conversations.delete(id);
      if (result.success) {
        if (activeConversationId === id) {
          onSelectConversation("");
        }
        await loadConversations();
      } else {
        setError(result.error || "Failed to delete conversation");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete conversation");
    }
  };

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    return date.toLocaleDateString() + " " + date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

  return (
    <Card className="flex flex-col h-full">
      <CardHeader className="flex flex-row items-center justify-between p-4 border-b border-cyan-900">
        <CardTitle className="flex items-center gap-2">
          <MessageSquare className="h-5 w-5" />
          Conversations
        </CardTitle>
        <Button variant="ghost" size="icon" onClick={onNewConversation} aria-label="New conversation">
          <Plus className="h-5 w-5" />
        </Button>
      </CardHeader>
      <CardContent className="flex-1 p-0">
        {error && (
          <div className="p-3 text-xs text-red-400 bg-red-900/20 border-b border-cyan-900">
            {error}
          </div>
        )}
        <form onSubmit={handleCreate} className="p-3 border-b border-cyan-900">
          <div className="flex gap-2">
            <Input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="New conversation title…"
              disabled={creating}
              className="flex-1"
              maxLength={200}
            />
            <Button type="submit" size="sm" disabled={creating || !newTitle.trim()}>
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            </Button>
          </div>
        </form>
        <ScrollArea className="flex-1">
          {loading ? (
            <div className="p-4 text-center text-cyan-500">
              <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2" />
              Loading conversations…
            </div>
          ) : conversations.length === 0 ? (
            <div className="p-4 text-center text-cyan-600">
              <MessageSquare className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p>No conversations yet</p>
              <p className="text-xs">Create one to get started</p>
            </div>
          ) : (
            <div className="divide-y divide-cyan-900">
              {conversations.map((conv) => (
                <div key={conv.id} className={cn("p-3 hover:bg-white/5 transition-colors", activeConversationId === conv.id && "bg-cyan-900/20")}>
                  {renamingId === conv.id ? (
                    <form onSubmit={(e) => { e.preventDefault(); handleRename(conv.id); }} className="flex gap-2">
                      <Input
                        value={renameTitle}
                        onChange={(e) => setRenameTitle(e.target.value)}
                        onBlur={() => setRenamingId(null)}
                        onKeyDown={(e) => { if (e.key === "Enter") handleRename(conv.id); }}
                        autoFocus
                        maxLength={200}
                        className="flex-1"
                      />
                      <Button type="submit" size="sm" variant="ghost">
                        <Edit2 className="h-4 w-4" />
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setRenamingId(null)}>
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </form>
                  ) : (
                    <div className="flex items-center justify-between">
                      <div className="flex-1 min-w-0" onClick={() => onSelectConversation(conv.id)}>
                        <p className={cn("font-medium truncate", activeConversationId === conv.id ? "text-cyan-100" : "text-cyan-300")}>
                          {conv.title}
                        </p>
                        <p className="text-xs text-cyan-600 truncate">
                          {formatDate(conv.updatedAt)} • {conv.messageCount} messages
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon" onClick={() => { setRenamingId(conv.id); setRenameTitle(conv.title); }} aria-label="Rename">
                          <Edit2 className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => handleDelete(conv.id)} aria-label="Delete" className="text-red-400 hover:bg-red-900/20">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
}