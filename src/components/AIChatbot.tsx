import React, { useState, useEffect, useRef } from 'react';
import {
  MessageSquare,
  X,
  Send,
  Sparkles,
  Bot,
  Minimize2,
  Maximize2,
  RefreshCw,
  ArrowRight,
  Shield,
  Phone,
  Clock,
  CheckCircle2,
  FileCode2,
  Layers,
  ChevronDown,
  Mail,
  Check,
  AlertCircle,
} from 'lucide-react';
import { useAdminSettings } from '../context/AdminSettingsContext';

interface ChatMessage {
  id: string;
  role: 'assistant' | 'user';
  content: string;
  timestamp: string;
  status?: 'sending' | 'sent' | 'failed';
  suggestedAction?: {
    type: string;
    label: string;
    url?: string;
  };
}

interface AIChatbotProps {
  onOpenQuoteModal?: (serviceId?: string, tierId?: string, itemTitle?: string) => void;
  onNavigate?: (page: string) => void;
}

export const AIChatbot: React.FC<AIChatbotProps> = ({ onOpenQuoteModal, onNavigate }) => {
  const { settings } = useAdminSettings();
  const chatbotConfig = settings.chatbot;

  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [hasUnread, setHasUnread] = useState(false);
  const [showTooltip, setShowTooltip] = useState(true);
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const isSubmittingRef = useRef(false);
  const [notificationToast, setNotificationToast] = useState<{ show: boolean; text: string } | null>(null);

  const [visitorId] = useState<string>(() => {
    try {
      let vid = localStorage.getItem('gp_visitor_id') || sessionStorage.getItem('gp_visitor_id');
      if (!vid && typeof document !== 'undefined') {
        const match = document.cookie.match(/(?:^|;\s*)gp_visitor_id=([^;]+)/);
        if (match) vid = decodeURIComponent(match[1]);
      }
      if (!vid) {
        vid = `visitor-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 8)}`;
      }
      localStorage.setItem('gp_visitor_id', vid);
      sessionStorage.setItem('gp_visitor_id', vid);
      if (typeof document !== 'undefined') {
        document.cookie = `gp_visitor_id=${encodeURIComponent(vid)}; path=/; max-age=31536000; SameSite=Lax`;
      }
      return vid;
    } catch {
      return `visitor-${Date.now().toString(36)}`;
    }
  });

  const persistConversationId = (cid: string) => {
    try {
      localStorage.setItem('gp_chat_conv_id', cid);
      sessionStorage.setItem('gp_chat_conv_id', cid);
      if (typeof document !== 'undefined') {
        document.cookie = `gp_chat_conv_id=${encodeURIComponent(cid)}; path=/; max-age=31536000; SameSite=Lax`;
      }
    } catch {}
  };

  const [conversationId, setConversationId] = useState<string>(() => {
    try {
      let cid = localStorage.getItem('gp_chat_conv_id') || sessionStorage.getItem('gp_chat_conv_id');
      if (!cid && typeof document !== 'undefined') {
        const match = document.cookie.match(/(?:^|;\s*)gp_chat_conv_id=([^;]+)/);
        if (match) cid = decodeURIComponent(match[1]);
      }
      if (!cid) {
        cid = `conv-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
      }
      persistConversationId(cid);
      return cid;
    } catch {
      return `conv-${Date.now()}`;
    }
  });

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    return [
      {
        id: 'welcome-msg',
        role: 'assistant',
        content:
          chatbotConfig.welcomeMessage ||
          'Hi there! 👋 Welcome to Graphics Punching. How can I help with your embroidery digitizing, vector redraw, custom patches, or screen printing project today?',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ];
  });

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [hasActiveConversation, setHasActiveConversation] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && localStorage.getItem('gp_chat_has_messages') === 'true';
    } catch {
      return false;
    }
  });

  // Real-time SSE listener only when visitor has opened chat or has an active persisted conversation
  useEffect(() => {
    if (!chatbotConfig || chatbotConfig.enabled === false) return;
    if (!isOpen && !hasActiveConversation) return;
    let eventSource: EventSource | null = null;
    let reconnectTimeout: any = null;
    let isMounted = true;
    let consecutiveDrops = 0;

    const connect = () => {
      if (!isMounted || consecutiveDrops >= 2) return;
      try {
        eventSource = new EventSource(
          `/api/site/events?role=visitor&conversationId=${encodeURIComponent(
            conversationId
          )}&visitorId=${encodeURIComponent(visitorId)}`
        );

        eventSource.onopen = () => {
          consecutiveDrops = 0;
        };

        eventSource.addEventListener('ping', () => {
          consecutiveDrops = 0;
        });

        eventSource.onmessage = (event) => {
          try {
            const packet = JSON.parse(event.data);
            const isMatch =
              (packet.conversationId && packet.conversationId === conversationId) ||
              (packet.conversation?.id && packet.conversation?.id === conversationId) ||
              (packet.visitorId && packet.visitorId === visitorId) ||
              (packet.conversation?.visitorId && packet.conversation?.visitorId === visitorId);

            if (!isMatch) return; // Strict visitor isolation: ignore any packet not for this visitor

            if (packet.type === 'chatbot_admin_reply' && packet.adminMessage) {
              const adminMsg = packet.adminMessage;
              setMessages((prev) => {
                if (prev.some((m) => m.id === adminMsg.id)) return prev;
                return [
                  ...prev,
                  {
                    id: adminMsg.id,
                    role: 'assistant',
                    content: `🛡️ **Administrator**: ${adminMsg.content}`,
                    timestamp:
                      adminMsg.timestamp ||
                      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  },
                ];
              });
              setHasUnread(true);
            } else if (packet.type === 'chatbot_conversation_update' && packet.newMessage) {
              const newMsg = packet.newMessage;
              if (newMsg.role === 'admin') {
                setMessages((prev) => {
                  if (prev.some((m) => m.id === newMsg.id)) return prev;
                  return [
                    ...prev,
                    {
                      id: newMsg.id,
                      role: 'assistant',
                      content: `🛡️ **Administrator**: ${newMsg.content}`,
                      timestamp:
                        newMsg.timestamp ||
                        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    },
                  ];
                });
                setHasUnread(true);
              }
            }
          } catch {
            // Ignore non-JSON packet
          }
        };

        eventSource.onerror = () => {
          consecutiveDrops += 1;
          if (eventSource) {
            try {
              eventSource.close();
            } catch {}
            eventSource = null;
          }
          // Stop reconnecting after 2 drops so serverless hosts don't spin; background polling handles sync
          if (isMounted && consecutiveDrops < 2) {
            clearTimeout(reconnectTimeout);
            reconnectTimeout = setTimeout(connect, 3000);
          }
        };
      } catch (e) {
        console.warn('SSE client error in chatbot:', e);
      }
    };

    connect();

    return () => {
      isMounted = false;
      if (eventSource) eventSource.close();
      clearTimeout(reconnectTimeout);
    };
  }, [conversationId, visitorId, chatbotConfig?.enabled, isOpen, hasActiveConversation]);

  // Restore conversation history only when visitor has an active persisted conversation
  useEffect(() => {
    if (!hasActiveConversation) return;
    let isMounted = true;
    const fetchExistingConversation = async () => {
      try {
        const res = await fetch(
          `/api/chatbot/conversation?conversationId=${encodeURIComponent(
            conversationId
          )}&visitorId=${encodeURIComponent(visitorId)}&_t=${Date.now()}`,
          { credentials: 'include', cache: 'no-store' }
        );
        if (res.ok) {
          const data = await res.json();
          if (
            isMounted &&
            data.success &&
            data.conversation &&
            Array.isArray(data.conversation.messages) &&
            data.conversation.messages.length > 0
          ) {
            try {
              localStorage.setItem('gp_chat_has_messages', 'true');
            } catch {}
            const mapped: ChatMessage[] = data.conversation.messages.map((m: any) => ({
              id: m.id,
              role: m.role === 'admin' ? 'assistant' : m.role,
              content: m.role === 'admin' ? `🛡️ **Administrator**: ${m.content}` : m.content,
              timestamp: m.timestamp,
              status: m.role === 'user' ? 'sent' : undefined,
              suggestedAction: m.suggestedAction,
            }));
            if (mapped.length > 0) {
              setMessages(mapped);
            }
          }
        }
      } catch {
        // Fallback silently to default welcome message
      }
    };

    fetchExistingConversation();
    return () => {
      isMounted = false;
    };
  }, [conversationId, visitorId, hasActiveConversation, isOpen]);

  // Reliable background poll every 10s while chat is open, active, and tab is visible
  useEffect(() => {
    if (!isOpen || !hasActiveConversation) return;
    const poll = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const res = await fetch(
          `/api/chatbot/conversation?conversationId=${encodeURIComponent(
            conversationId
          )}&visitorId=${encodeURIComponent(visitorId)}&_t=${Date.now()}`,
          { credentials: 'include', cache: 'no-store' }
        );
        if (res.ok) {
          const data = await res.json();
          if (
            data.success &&
            data.conversation &&
            Array.isArray(data.conversation.messages)
          ) {
            setMessages((prev) => {
              const existingIds = new Set(prev.map((m) => m.id));
              const newItems = data.conversation.messages.filter(
                (m: any) => !existingIds.has(m.id)
              );
              if (newItems.length === 0) return prev;
              const mappedNew: ChatMessage[] = newItems.map((m: any) => ({
                id: m.id,
                role: m.role === 'admin' ? 'assistant' : m.role,
                content:
                  m.role === 'admin'
                    ? `🛡️ **Administrator**: ${m.content}`
                    : m.content,
                timestamp: m.timestamp,
                status: m.role === 'user' ? 'sent' : undefined,
                suggestedAction: m.suggestedAction,
              }));
              return [...prev, ...mappedNew];
            });
          }
        }
      } catch {}
    };

    const pollInterval = setInterval(poll, 10000);
    return () => clearInterval(pollInterval);
  }, [isOpen, hasActiveConversation, conversationId, visitorId]);

  const showTimedToast = (text: string) => {
    setNotificationToast({ show: true, text });
    setTimeout(() => {
      setNotificationToast(null);
    }, 4500);
  };

  // Auto-scroll to bottom of messages
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen && !isMinimized) {
      scrollToBottom();
    }
  }, [messages, isOpen, isMinimized, isLoading]);

  // Handle auto-open if configured in settings
  useEffect(() => {
    if (chatbotConfig.autoOpenDelaySeconds > 0 && !isOpen) {
      const timer = setTimeout(() => {
        const hasOpened = sessionStorage.getItem('gp_chatbot_opened');
        if (!hasOpened) {
          setIsOpen(true);
          setShowTooltip(false);
          sessionStorage.setItem('gp_chatbot_opened', 'true');
        }
      }, chatbotConfig.autoOpenDelaySeconds * 1000);
      return () => clearTimeout(timer);
    }
  }, [chatbotConfig.autoOpenDelaySeconds, isOpen]);

  // Dismiss tooltip after 10 seconds
  useEffect(() => {
    const timer = setTimeout(() => {
      setShowTooltip(false);
    }, 10000);
    return () => clearTimeout(timer);
  }, []);

  const handleSendMessage = async (
    textToSend?: string,
    sourceType: 'user_message' | 'quick_reply' = 'user_message'
  ) => {
    const text = (textToSend !== undefined ? textToSend : inputMessage).trim();
    if (!text || isLoading || isSubmittingRef.current) return;

    isSubmittingRef.current = true;
    const userMessageId = `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const userMessage: ChatMessage = {
      id: userMessageId,
      role: 'user',
      content: text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status: 'sending',
    };

    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setHasActiveConversation(true);
    try {
      localStorage.setItem('gp_chat_has_messages', 'true');
    } catch {}
    setInputMessage('');
    setIsLoading(true);

    let messagePostedSuccessfully = false;

    // 1. Persist visitor message to server database before reporting "Sent"
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const postRes = await fetch('/api/chatbot/message', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: userMessageId,
            conversationId,
            visitorId,
            visitorName: `Visitor #${visitorId.slice(-4).toUpperCase()}`,
            message: text,
            role: 'user',
            type: sourceType,
            sessionInfo: {
              conversationId,
              visitorId,
              url: window.location.href,
              platform: typeof navigator !== 'undefined' ? navigator.platform : 'Web',
              viewport: typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : 'Desktop',
            },
          }),
        });
        const postJson = await postRes.json().catch(() => null);
        if (postRes.ok && postJson?.success) {
          messagePostedSuccessfully = true;
          setMessages((prev) =>
            prev.map((m) => (m.id === userMessageId ? { ...m, status: 'sent' } : m))
          );
          if (
            postJson.adminAlert?.deliveryStatus === 'sent' ||
            postJson.adminAlert?.deliveryStatus === 'queued'
          ) {
            showTimedToast('Message delivered & support desk notified');
          }
          break;
        }
      } catch (postErr) {
        if (attempt === 2) console.warn('Could not persist chat message after 3 attempts:', postErr);
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }

    if (!messagePostedSuccessfully) {
      setMessages((prev) =>
        prev.map((m) => (m.id === userMessageId ? { ...m, status: 'failed' } : m))
      );
      setIsLoading(false);
      isSubmittingRef.current = false;
      return;
    }

    try {
      // 2. Request Gemini response (server persists assistant reply directly when conversationId/visitorId match)
      const response = await fetch('/api/gemini/chat', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          conversationId,
          visitorId,
          messages: newMessages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          settings: {
            botName: chatbotConfig.botName,
            botRole: chatbotConfig.botRole,
            tone: chatbotConfig.tone,
            customKnowledge: chatbotConfig.customKnowledge,
            supportEmail: chatbotConfig.supportEmail || settings.contact.email,
            supportPhone: chatbotConfig.supportPhone || settings.contact.phone,
          },
        }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) {
        throw new Error(data?.error || `HTTP error ${response.status}`);
      }

      const replyText = data.reply;
      const persistedAssistant = data.assistantMessage;

      const assistantMessage: ChatMessage = {
        id: persistedAssistant?.id || `assistant-${Date.now()}`,
        role: 'assistant',
        content: persistedAssistant?.content || replyText,
        timestamp:
          persistedAssistant?.timestamp ||
          new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        suggestedAction: persistedAssistant?.suggestedAction || data.suggestedAction,
      };

      setMessages((prev) => {
        if (prev.some((m) => m.id === assistantMessage.id)) return prev;
        return [...prev, assistantMessage];
      });
    } catch (err) {
      console.warn('AI chat endpoint unavailable:', err);
      const supportEmail = chatbotConfig.supportEmail || settings.contact.email || 'graphicspunching264@gmail.com';
      const supportPhone = chatbotConfig.supportPhone || settings.contact.phone || '+1 (607) 205-0030';
      setMessages((prev) => [
        ...prev,
        {
          id: `notice-${Date.now()}`,
          role: 'assistant',
          content: `Your message has been delivered to our support team, but automated AI replies are temporarily unavailable. A specialist will reply here shortly, or you can reach us directly at **${supportEmail}** / **${supportPhone}**.`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          suggestedAction: { type: 'quote', label: '⚡ Request Instant Quote' },
        },
      ]);
    } finally {
      setIsLoading(false);
      isSubmittingRef.current = false;
    }
  };

  const retryFailedMessage = async (failedMsg: ChatMessage) => {
    if (isLoading || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsLoading(true);

    setMessages((prev) =>
      prev.map((m) => (m.id === failedMsg.id ? { ...m, status: 'sending' } : m))
    );

    let messagePostedSuccessfully = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const postRes = await fetch('/api/chatbot/message', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: failedMsg.id,
            conversationId,
            visitorId,
            visitorName: `Visitor #${visitorId.slice(-4).toUpperCase()}`,
            message: failedMsg.content,
            role: 'user',
            type: 'user_message',
            sessionInfo: {
              conversationId,
              visitorId,
              url: window.location.href,
              platform: typeof navigator !== 'undefined' ? navigator.platform : 'Web',
              viewport: typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : 'Desktop',
            },
          }),
        });
        const postJson = await postRes.json().catch(() => null);
        if (postRes.ok && postJson?.success) {
          messagePostedSuccessfully = true;
          setMessages((prev) =>
            prev.map((m) => (m.id === failedMsg.id ? { ...m, status: 'sent' } : m))
          );
          if (
            postJson.adminAlert?.deliveryStatus === 'sent' ||
            postJson.adminAlert?.deliveryStatus === 'queued'
          ) {
            showTimedToast('Message delivered & support desk notified');
          }
          break;
        }
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }

    if (!messagePostedSuccessfully) {
      setMessages((prev) =>
        prev.map((m) => (m.id === failedMsg.id ? { ...m, status: 'failed' } : m))
      );
      setIsLoading(false);
      isSubmittingRef.current = false;
      return;
    }

    try {
      const response = await fetch('/api/gemini/chat', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId,
          visitorId,
          messages: messages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          settings: {
            botName: chatbotConfig.botName,
            botRole: chatbotConfig.botRole,
            tone: chatbotConfig.tone,
            customKnowledge: chatbotConfig.customKnowledge,
            supportEmail: chatbotConfig.supportEmail || settings.contact.email,
            supportPhone: chatbotConfig.supportPhone || settings.contact.phone,
          },
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) {
        throw new Error(data?.error || `HTTP error ${response.status}`);
      }
      const persistedAssistant = data.assistantMessage;
      const assistantMessage: ChatMessage = {
        id: persistedAssistant?.id || `assistant-${Date.now()}`,
        role: 'assistant',
        content: persistedAssistant?.content || data.reply,
        timestamp:
          persistedAssistant?.timestamp ||
          new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        suggestedAction: persistedAssistant?.suggestedAction || data.suggestedAction,
      };
      setMessages((prev) => {
        if (prev.some((m) => m.id === assistantMessage.id)) return prev;
        return [...prev, assistantMessage];
      });
    } catch {
      const supportEmail = chatbotConfig.supportEmail || settings.contact.email || 'graphicspunching264@gmail.com';
      const supportPhone = chatbotConfig.supportPhone || settings.contact.phone || '+1 (607) 205-0030';
      setMessages((prev) => [
        ...prev,
        {
          id: `notice-${Date.now()}`,
          role: 'assistant',
          content: `Your message has been delivered to our support team, but automated AI replies are temporarily unavailable. A specialist will reply here shortly, or you can reach us directly at **${supportEmail}** / **${supportPhone}**.`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          suggestedAction: { type: 'quote', label: '⚡ Request Instant Quote' },
        },
      ]);
    } finally {
      setIsLoading(false);
      isSubmittingRef.current = false;
    }
  };

  const handleQuickPromptClick = (prompt: string) => {
    handleSendMessage(prompt, 'quick_reply');
  };

  const handleHeaderQuoteClick = async () => {
    const text = '⚡ Requested Instant Quote via Header Shortcut';
    const msgId = `quote-${Date.now()}`;
    try {
      await fetch('/api/chatbot/message', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: msgId,
          conversationId,
          visitorId,
          visitorName: `Visitor #${visitorId.slice(-4).toUpperCase()}`,
          message: text,
          role: 'user',
          type: 'quick_action',
        }),
      });
    } catch {}
    if (onOpenQuoteModal) onOpenQuoteModal('vector-artwork', 'simple-vector');
  };

  const handleActionClick = async (action: { type: string; label: string; url?: string }) => {
    const actionText = `⚡ Selected Action: ${action.label} (${action.type})`;

    // Persist to server as a user interaction message (server triggers single deduplicated admin alert)
    try {
      await fetch('/api/chatbot/message', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId,
          visitorId,
          visitorName: `Visitor #${visitorId.slice(-4).toUpperCase()}`,
          message: actionText,
          role: 'user',
          type: 'quick_action',
          sessionInfo: {
            conversationId,
            visitorId,
            url: window.location.href,
            platform: typeof navigator !== 'undefined' ? navigator.platform : 'Web',
          },
        }),
      });
    } catch {}

    if (action.type === 'quote') {
      if (onOpenQuoteModal) {
        onOpenQuoteModal('vector-artwork', 'simple-vector');
      } else {
        window.location.hash = '#/contact';
      }
    } else if (action.type === 'navigate' && action.url) {
      if (onNavigate && action.url.startsWith('#/')) {
        const page = action.url.replace('#/', '');
        onNavigate(page);
      } else {
        window.location.hash = action.url;
      }
    } else if (action.type === 'contact') {
      if (onNavigate) {
        onNavigate('contact');
      } else {
        window.location.hash = '#/contact';
      }
    }
  };

  const handleResetChat = () => {
    const newConvId = `conv-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
    persistConversationId(newConvId);
    setConversationId(newConvId);
    setHasActiveConversation(false);
    try {
      localStorage.removeItem('gp_chat_has_messages');
    } catch {}
    setHasUnread(false);
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        content:
          chatbotConfig.welcomeMessage ||
          'Hi there! 👋 How can I help with your embroidery digitizing, vector redraw, custom patches, or screen printing project today?',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  const isBottomLeft = chatbotConfig.position === 'bottom-left';

  // Format message text with basic markdown (bold, bullet points, line breaks, links)
  const renderFormattedContent = (content: string) => {
    const lines = content.split('\n');
    return lines.map((line, idx) => {
      // Parse markdown bold and links
      const parts = line.split(/(\*\*.*?\*\*|\[.*?\]\(.*?\))/g);
      return (
        <div key={idx} className={line.trim() === '' ? 'h-2' : 'min-h-[1.2em]'}>
          {parts.map((part, pIdx) => {
            if (part.startsWith('**') && part.endsWith('**')) {
              return (
                <strong key={pIdx} className="font-bold text-white">
                  {part.slice(2, -2)}
                </strong>
              );
            }
            if (part.startsWith('[') && part.includes('](') && part.endsWith(')')) {
              const match = part.match(/\[(.*?)\]\((.*?)\)/);
              if (match) {
                return (
                  <a
                    key={pIdx}
                    href={match[2]}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#FFC400] underline font-semibold hover:text-[#ffcf33] break-all"
                  >
                    {match[1]}
                  </a>
                );
              }
            }
            return <span key={pIdx}>{part}</span>;
          })}
        </div>
      );
    });
  };

  // Don't render anything if the chatbot is disabled in Management Portal
  if (!chatbotConfig || chatbotConfig.enabled === false) {
    return null;
  }

  return (
    <div
      id="gp-ai-chatbot-root"
      className={`fixed z-50 transition-all duration-300 font-sans ${
        isBottomLeft
          ? 'left-4 sm:left-6 bottom-4 sm:bottom-6'
          : 'right-4 sm:right-6 bottom-4 sm:bottom-6'
      }`}
    >
      {/* 1. FLOATING ACTION LAUNCH BUTTON (When Closed) */}
      {!isOpen && (
        <div className="relative flex items-center">
          {/* Tooltip / Teaser Bubble */}
          {showTooltip && (
            <div
              className={`absolute bottom-full mb-3 whitespace-nowrap bg-zinc-900/95 backdrop-blur border border-[#FFC400]/40 text-white text-xs px-3.5 py-2 rounded-xl shadow-2xl flex items-center gap-2 animate-bounce cursor-pointer ${
                isBottomLeft ? 'left-0' : 'right-0'
              }`}
              onClick={() => {
                setIsOpen(true);
                setShowTooltip(false);
              }}
            >
              <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-medium">
                Need a fast <strong className="text-[#FFC400]">DST</strong> or{' '}
                <strong className="text-[#FFC400]">Vector</strong> quote?
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowTooltip(false);
                }}
                className="text-zinc-400 hover:text-white p-0.5 rounded"
                aria-label="Dismiss message"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Main Floating Trigger Button */}
          <button
            type="button"
            id="gp-chatbot-launcher"
            onClick={() => {
              setIsOpen(true);
              setShowTooltip(false);
              setHasUnread(false);
            }}
            className="group relative flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-zinc-950 border-2 border-[#FFC400] text-[#FFC400] shadow-[0_10px_30px_rgba(255,196,0,0.35)] hover:scale-105 active:scale-95 transition-all duration-200 cursor-pointer overflow-hidden"
            aria-label="Open AI Production Assistant"
          >
            {/* Background Glow Effect */}
            <div className="absolute inset-0 bg-gradient-to-tr from-[#FFC400]/20 via-transparent to-transparent opacity-80 group-hover:opacity-100 transition-opacity" />

            <div className="relative flex items-center justify-center">
              <Bot className="w-7 h-7 sm:w-8 sm:h-8 text-[#FFC400] transition-transform group-hover:rotate-6" />
              <Sparkles className="w-3.5 h-3.5 text-white absolute -top-1.5 -right-1.5 animate-pulse" />
            </div>

            {/* Active Online Indicator Ring */}
            <span className="absolute top-2 right-2 flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500 border border-zinc-950" />
            </span>

            {/* Unread Admin Reply Badge */}
            {hasUnread && (
              <span className="absolute -top-1 -left-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-[10px] font-black text-white shadow-lg animate-bounce border-2 border-zinc-950">
                1
              </span>
            )}
          </button>
        </div>
      )}

      {/* 2. CHATBOT WINDOW (When Open) */}
      {isOpen && (
        <div
          id="gp-chatbot-window"
          className={`bg-zinc-950/98 backdrop-blur-xl border border-zinc-800 shadow-[0_20px_60px_rgba(0,0,0,0.85)] rounded-2xl sm:rounded-3xl flex flex-col overflow-hidden transition-all duration-300 ${
            isMinimized
              ? 'w-72 sm:w-80 h-16'
              : isMaximized
              ? 'w-[calc(100vw-24px)] sm:w-[580px] md:w-[680px] h-[720px] max-h-[calc(100dvh-24px)]'
              : 'w-[calc(100vw-24px)] sm:w-[410px] md:w-[440px] h-[580px] max-h-[calc(100dvh-96px)]'
          }`}
        >
          {/* A. HEADER */}
          <div className="px-4 py-3 bg-zinc-900/90 border-b border-zinc-800/80 flex items-center justify-between gap-2 select-none">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="relative flex-shrink-0">
                <div className="w-9 h-9 rounded-xl bg-zinc-800 border border-[#FFC400]/40 flex items-center justify-center text-[#FFC400]">
                  <Bot className="w-5 h-5" />
                </div>
                <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-emerald-500 border-2 border-zinc-900 rounded-full" />
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-black tracking-tight text-white truncate">
                    {chatbotConfig.botName || 'Punchy AI'}
                  </h3>
                  <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-[#FFC400]/20 text-[#FFC400] border border-[#FFC400]/30">
                    Live
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 truncate">
                  {chatbotConfig.botRole || 'Graphics Punching Virtual Assistant'}
                </p>
              </div>
            </div>

            {/* Header Action Buttons */}
            <div className="flex items-center gap-1">
              {chatbotConfig.enableInstantQuoteShortcut && !isMinimized && (
                <button
                  type="button"
                  onClick={handleHeaderQuoteClick}
                  className="hidden xs:flex items-center gap-1 text-[11px] font-bold bg-[#FFC400] text-black px-2.5 py-1 rounded-lg hover:bg-[#ffcf33] active:scale-95 transition-all shadow-sm cursor-pointer"
                  title="Request Instant Quote"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Quote</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleResetChat}
                className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                title="Restart conversation"
                aria-label="Restart chat"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsMinimized(!isMinimized);
                  if (isMaximized) setIsMaximized(false);
                }}
                className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                title={isMinimized ? 'Expand' : 'Minimize'}
                aria-label={isMinimized ? 'Expand chat' : 'Minimize chat'}
              >
                <Minimize2 className="w-3.5 h-3.5" />
              </button>

              {!isMinimized && (
                <button
                  type="button"
                  onClick={() => setIsMaximized(!isMaximized)}
                  className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                  title={isMaximized ? 'Restore size' : 'Maximize window'}
                  aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
                >
                  {isMaximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 text-zinc-400 hover:text-red-400 hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                title="Close chat"
                aria-label="Close chat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* B. BODY & MESSAGES (Hidden if Minimized) */}
          {!isMinimized && (
            <>
              <div className="flex-1 p-4 overflow-y-auto space-y-4 text-xs sm:text-[13px] scrollbar-thin scrollbar-thumb-zinc-800 scrollbar-track-transparent">
                {/* Security and Trust Banner */}
                <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-2.5 flex items-center justify-between text-[11px] text-zinc-400">
                  <div className="flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-[#FFC400]" />
                    <span>Tested Production Files • 12-24h Delivery</span>
                  </div>
                  <span className="text-emerald-400 font-semibold flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    24/7 Active
                  </span>
                </div>

                {/* Instant Email Notification Banner (when interaction occurs) */}
                {notificationToast && (
                  <div className="bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[11px] px-3 py-2 rounded-xl flex items-center justify-between shadow-sm animate-fadeIn">
                    <div className="flex items-center gap-2 min-w-0">
                      <Mail className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0 animate-pulse" />
                      <span className="font-medium truncate">{notificationToast.text}</span>
                    </div>
                    <span className="text-[9px] bg-emerald-500/20 text-emerald-400 font-bold px-1.5 py-0.5 rounded uppercase tracking-wider flex-shrink-0 ml-2">
                      Notified
                    </span>
                  </div>
                )}

                {/* Message Stream */}
                {messages.map((msg) => {
                  const isAssistant = msg.role === 'assistant';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isAssistant ? 'items-start' : 'items-end'}`}
                    >
                      <div className="flex items-end gap-2 max-w-[90%]">
                        {isAssistant && chatbotConfig.showAvatar && (
                          <div className="w-6 h-6 rounded-lg bg-zinc-800 border border-[#FFC400]/40 flex items-center justify-center text-[#FFC400] flex-shrink-0 text-[10px]">
                            <Bot className="w-3.5 h-3.5" />
                          </div>
                        )}

                        <div
                          className={`p-3.5 rounded-2xl leading-relaxed transition-all ${
                            isAssistant
                              ? 'bg-zinc-900/90 text-zinc-200 border border-zinc-800 rounded-bl-sm shadow-md'
                              : 'bg-[#FFC400] text-zinc-950 font-medium rounded-br-sm shadow-md'
                          }`}
                        >
                          {isAssistant ? (
                            <div className="space-y-1.5">{renderFormattedContent(msg.content)}</div>
                          ) : (
                            <div className="whitespace-pre-wrap">{msg.content}</div>
                          )}

                          {/* Action Button inside Assistant Message */}
                          {isAssistant && msg.suggestedAction && (
                            <div className="mt-3 pt-2.5 border-t border-zinc-800/80 flex items-center">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleActionClick(msg.suggestedAction!);
                                }}
                                className="inline-flex items-center gap-1.5 text-xs font-black bg-[#FFC400] text-black px-3 py-1.5 rounded-lg hover:bg-[#ffcf33] active:scale-95 transition-all shadow-sm cursor-pointer"
                              >
                                <span>{msg.suggestedAction.label}</span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 text-[9px] text-zinc-500 mt-1 px-1">
                        <span>{msg.timestamp}</span>
                        {msg.role === 'user' && (
                          <>
                            {msg.status === 'sending' && (
                              <span className="flex items-center gap-1 text-amber-400 font-bold">
                                <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                                <span>Sending</span>
                              </span>
                            )}
                            {msg.status === 'sent' && (
                              <span className="flex items-center text-emerald-400 font-bold" title="Delivered to support desk">
                                <Check className="w-2.5 h-2.5" />
                                <span>Sent</span>
                              </span>
                            )}
                            {msg.status === 'failed' && (
                              <span className="flex items-center gap-1 text-red-400 font-bold">
                                <AlertCircle className="w-2.5 h-2.5" />
                                <span>Failed</span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    retryFailedMessage(msg);
                                  }}
                                  className="underline text-red-300 hover:text-white cursor-pointer ml-0.5"
                                >
                                  Retry
                                </button>
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Loading / Typing State */}
                {isLoading && (
                  <div className="flex items-center gap-2 text-zinc-400 text-xs">
                    <div className="w-6 h-6 rounded-lg bg-zinc-800 border border-[#FFC400]/40 flex items-center justify-center text-[#FFC400] flex-shrink-0">
                      <Bot className="w-3.5 h-3.5" />
                    </div>
                    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl rounded-bl-sm px-4 py-2.5 flex items-center gap-1.5">
                      <div className="w-1.5 h-1.5 rounded-full bg-[#FFC400] animate-bounce" style={{ animationDelay: '0ms' }} />
                      <div className="w-1.5 h-1.5 rounded-full bg-[#FFC400] animate-bounce" style={{ animationDelay: '150ms' }} />
                      <div className="w-1.5 h-1.5 rounded-full bg-[#FFC400] animate-bounce" style={{ animationDelay: '300ms' }} />
                      <span className="text-[11px] text-zinc-400 ml-1.5 font-medium">Thinking...</span>
                    </div>
                  </div>
                )}

                {/* Quick Prompts (Display below welcome message if user hasn't asked yet) */}
                {messages.length === 1 && chatbotConfig.quickPrompts && chatbotConfig.quickPrompts.length > 0 && (
                  <div className="pt-2">
                    <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                      <Sparkles className="w-3 h-3 text-[#FFC400]" />
                      <span>Popular Inquiries:</span>
                    </p>
                    <div className="flex flex-col gap-1.5">
                      {chatbotConfig.quickPrompts.map((prompt, pIdx) => (
                        <button
                          key={pIdx}
                          type="button"
                          onClick={() => handleQuickPromptClick(prompt)}
                          className="text-left text-xs bg-zinc-900/80 hover:bg-zinc-800/90 text-zinc-300 hover:text-white border border-zinc-800 hover:border-[#FFC400]/40 rounded-xl px-3 py-2 transition-all flex items-center justify-between group cursor-pointer"
                        >
                          <span className="line-clamp-1">{prompt}</span>
                          <ArrowRight className="w-3 h-3 text-zinc-500 group-hover:text-[#FFC400] group-hover:translate-x-0.5 transition-all flex-shrink-0 ml-2" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* C. FOOTER & INPUT BAR */}
              <div className="p-3 bg-zinc-900/95 border-t border-zinc-800/80">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendMessage();
                  }}
                  className="flex items-end gap-2"
                >
                  <div className="flex-1 bg-zinc-950 border border-zinc-800 focus-within:border-[#FFC400]/70 rounded-xl px-3 py-2 transition-colors flex items-center">
                    <textarea
                      ref={textareaRef}
                      value={inputMessage}
                      onChange={(e) => setInputMessage(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendMessage();
                        }
                      }}
                      placeholder={
                        chatbotConfig.placeholderText ||
                        'Ask about pricing, turnarounds, DST/PES files...'
                      }
                      rows={1}
                      className="w-full bg-transparent text-xs sm:text-sm text-white placeholder-zinc-500 resize-none focus:outline-none max-h-24 leading-relaxed"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={!inputMessage.trim() || isLoading}
                    className="w-10 h-10 rounded-xl bg-[#FFC400] text-black flex items-center justify-center font-bold hover:bg-[#ffcf33] active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex-shrink-0 shadow-md cursor-pointer"
                    aria-label="Send message"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>

                {/* Bottom Disclaimer */}
                <div className="mt-2 text-center">
                  <p className="text-[10px] text-zinc-500">
                    Graphics Punching Digital Studio • Tajima DST, PES & Vector specialists
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
