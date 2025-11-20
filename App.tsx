import React, { useState, useRef, useEffect, useCallback } from 'react';
import { 
  Send, 
  Bot, 
  User, 
  Plus, 
  MessageSquare, 
  Menu, 
  X, 
  BrainCircuit, 
  Sparkles,
  Zap,
  AlertCircle
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { Message, ChatSession, ModelMode } from './types';
import { streamChatResponse, generateTitle } from './services/gemini';
import MarkdownRenderer from './components/MarkdownRenderer';

const App: React.FC = () => {
  // -- State --
  const [sessions, setSessions] = useState<ChatSession[]>(() => {
    // Load from local storage if available
    const saved = localStorage.getItem('gemini_sessions');
    return saved ? JSON.parse(saved) : [];
  });
  
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [modelMode, setModelMode] = useState<ModelMode>(ModelMode.STANDARD);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Refs for auto-scrolling and current message chunks
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // -- Derived State --
  const currentSession = sessions.find(s => s.id === currentSessionId);
  const messages = currentSession?.messages || [];

  // -- Effects --

  useEffect(() => {
    localStorage.setItem('gemini_sessions', JSON.stringify(sessions));
  }, [sessions]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isStreaming]);

  // -- Handlers --

  const createNewSession = useCallback(() => {
    const newSession: ChatSession = {
      id: uuidv4(),
      title: 'New Chat',
      messages: [],
      createdAt: Date.now(),
    };
    setSessions(prev => [newSession, ...prev]);
    setCurrentSessionId(newSession.id);
    setInput('');
    setError(null);
    if (window.innerWidth < 768) {
        setIsSidebarOpen(false);
    }
  }, []);

  // Initialize first session if none
  useEffect(() => {
    if (sessions.length === 0) {
      createNewSession();
    } else if (!currentSessionId) {
      setCurrentSessionId(sessions[0].id);
    }
  }, [sessions.length, currentSessionId, createNewSession]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const adjustTextareaHeight = () => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
    }
  };

  const handleSend = async () => {
    if (!input.trim() || isStreaming || !currentSessionId) return;

    const userText = input.trim();
    setInput('');
    setError(null);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';

    const newMessage: Message = {
      id: uuidv4(),
      role: 'user',
      content: userText,
      timestamp: Date.now(),
    };

    // Optimistic update
    setSessions(prev => prev.map(session => {
      if (session.id === currentSessionId) {
        return {
          ...session,
          messages: [...session.messages, newMessage]
        };
      }
      return session;
    }));

    // Generate title if it's the first message
    if (messages.length === 0) {
      generateTitle(userText).then(title => {
        setSessions(prev => prev.map(s => 
          s.id === currentSessionId ? { ...s, title } : s
        ));
      });
    }

    setIsStreaming(true);

    // Placeholder for AI response
    const aiMessageId = uuidv4();
    const aiMessagePlaceholder: Message = {
      id: aiMessageId,
      role: 'model',
      content: '', // Will fill this in
      timestamp: Date.now(),
      isThinking: modelMode === ModelMode.THINKING
    };

    setSessions(prev => prev.map(session => {
        if (session.id === currentSessionId) {
          return {
            ...session,
            messages: [...session.messages, aiMessagePlaceholder]
          };
        }
        return session;
      }));

    let accumulatedResponse = '';

    try {
      // Pass current history (excluding the placeholder we just added)
      // and the new user message.
      // We need to reconstruct history including the new user message for the API context,
      // but `streamChatResponse` function handles appending the current message.
      await streamChatResponse(
        messages, // Previous history
        userText, // Current input
        modelMode,
        (chunk) => {
          accumulatedResponse += chunk;
          setSessions(prev => prev.map(session => {
            if (session.id === currentSessionId) {
              return {
                ...session,
                messages: session.messages.map(msg => 
                  msg.id === aiMessageId 
                    ? { ...msg, content: accumulatedResponse }
                    : msg
                )
              };
            }
            return session;
          }));
        }
      );
    } catch (err: any) {
      console.error(err);
      setError("Failed to generate response. Please try again.");
      // Remove the empty placeholder if it failed completely? 
      // Or leave it with an error message? Let's append error text.
      setSessions(prev => prev.map(session => {
        if (session.id === currentSessionId) {
          return {
            ...session,
            messages: session.messages.map(msg => 
              msg.id === aiMessageId 
                ? { ...msg, content: accumulatedResponse + "\n\n[Error generating response]" }
                : msg
            )
          };
        }
        return session;
      }));
    } finally {
      setIsStreaming(false);
    }
  };

  const deleteSession = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const newSessions = sessions.filter(s => s.id !== id);
    setSessions(newSessions);
    if (currentSessionId === id) {
        if (newSessions.length > 0) {
            setCurrentSessionId(newSessions[0].id);
        } else {
            createNewSession();
        }
    }
  };

  // -- Render --

  return (
    <div className="flex h-full bg-gray-900 text-white font-sans">
      
      {/* Mobile Overlay */}
      {isSidebarOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-20 md:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <div className={`
        fixed inset-y-0 left-0 z-30 w-[260px] bg-gray-950 flex flex-col transition-transform duration-300 ease-in-out
        ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'}
        md:relative md:translate-x-0 border-r border-gray-800
      `}>
        <div className="p-3 flex-none">
          <button
            onClick={createNewSession}
            className="flex items-center gap-3 w-full px-3 py-3 rounded-md border border-gray-700 hover:bg-gray-800 transition-colors text-sm text-white"
          >
            <Plus size={16} />
            New Chat
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-2">
          <div className="text-xs font-semibold text-gray-500 px-3 py-2">Recent</div>
          {sessions.map(session => (
            <div
              key={session.id}
              onClick={() => {
                setCurrentSessionId(session.id);
                if (window.innerWidth < 768) setIsSidebarOpen(false);
              }}
              className={`
                group flex items-center gap-3 px-3 py-3 rounded-md text-sm cursor-pointer transition-colors relative
                ${currentSessionId === session.id ? 'bg-gray-800 text-white' : 'text-gray-300 hover:bg-gray-900'}
              `}
            >
              <MessageSquare size={16} className="text-gray-400 flex-none" />
              <div className="truncate flex-1 relative pr-6">
                {session.title}
                <div className={`absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-transparent ${currentSessionId === session.id ? 'from-gray-800' : 'from-gray-950 group-hover:from-gray-900'}`}></div>
              </div>
              
              {/* Delete button (visible on hover or active) */}
              {(currentSessionId === session.id || true) && ( // Always rendering for layout, hiding via opacity
                <button 
                    onClick={(e) => deleteSession(e, session.id)}
                    className={`absolute right-2 text-gray-400 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity`}
                >
                    <X size={14} />
                </button>
              )}
            </div>
          ))}
        </div>
        
        <div className="p-4 border-t border-gray-800 text-xs text-gray-500 flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-green-500"></div>
          Gemini API Connected
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col h-full relative">
        
        {/* Header */}
        <div className="h-14 flex items-center justify-between px-4 border-b border-gray-800 bg-gray-900/95 backdrop-blur z-10">
          <div className="flex items-center gap-3">
            <button 
              className="md:hidden text-gray-400 hover:text-white"
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            >
              <Menu size={20} />
            </button>
            <div className="font-medium text-gray-200 flex items-center gap-2">
                Gemini Chat
                <span className="text-xs px-2 py-0.5 bg-gray-800 rounded-full text-gray-400 border border-gray-700">
                    {modelMode === ModelMode.STANDARD ? 'Flash 2.5' : 'Pro 3.0'}
                </span>
            </div>
          </div>
          
          {/* Model Toggles */}
          <div className="flex bg-gray-800 p-1 rounded-lg">
            <button
              onClick={() => setModelMode(ModelMode.STANDARD)}
              className={`
                flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-all
                ${modelMode === ModelMode.STANDARD 
                  ? 'bg-gray-700 text-white shadow-sm' 
                  : 'text-gray-400 hover:text-gray-200'}
              `}
            >
              <Zap size={14} />
              Fast
            </button>
            <button
              onClick={() => setModelMode(ModelMode.THINKING)}
              className={`
                flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-all
                ${modelMode === ModelMode.THINKING 
                  ? 'bg-brand-600 text-white shadow-sm' 
                  : 'text-gray-400 hover:text-gray-200'}
              `}
            >
              <BrainCircuit size={14} />
              Deep Think
            </button>
          </div>
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto p-4 md:p-6 scroll-smooth">
            <div className="max-w-3xl mx-auto flex flex-col gap-6 pb-8">
                
                {messages.length === 0 && (
                    <div className="flex flex-col items-center justify-center h-[60vh] text-center text-gray-400">
                        <div className="w-16 h-16 bg-gray-800 rounded-2xl flex items-center justify-center mb-4 text-brand-500">
                             <Sparkles size={32} />
                        </div>
                        <h2 className="text-2xl font-semibold text-white mb-2">How can I help you today?</h2>
                        <p className="max-w-md text-sm text-gray-500">
                            Select "Deep Think" mode for complex reasoning tasks, math, or coding problems.
                        </p>
                    </div>
                )}

                {messages.map((msg) => (
                    <div key={msg.id} className={`flex gap-4 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        
                        {/* Bot Avatar */}
                        {msg.role === 'model' && (
                            <div className={`
                                w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 mt-1
                                ${msg.isThinking ? 'bg-brand-600 text-white' : 'bg-green-600 text-white'}
                            `}>
                                {msg.isThinking ? <BrainCircuit size={16} /> : <Bot size={16} />}
                            </div>
                        )}

                        <div className={`flex flex-col max-w-[85%] md:max-w-[75%] ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                            {/* Name Label */}
                            <div className="text-xs text-gray-400 mb-1 px-1">
                                {msg.role === 'user' ? 'You' : (msg.isThinking ? 'Gemini Pro (Thinking)' : 'Gemini')}
                            </div>

                            {/* Message Bubble */}
                            <div className={`
                                rounded-2xl px-4 py-3 shadow-sm overflow-hidden text-sm md:text-base
                                ${msg.role === 'user' 
                                    ? 'bg-gray-750 text-white rounded-tr-sm' 
                                    : 'bg-transparent text-gray-100 px-0 py-0 w-full'}
                            `}>
                                {msg.role === 'user' ? (
                                    <div className="whitespace-pre-wrap">{msg.content}</div>
                                ) : (
                                    <MarkdownRenderer content={msg.content} />
                                )}
                            </div>
                        </div>

                        {/* User Avatar */}
                        {msg.role === 'user' && (
                            <div className="w-8 h-8 bg-gray-700 rounded-full flex items-center justify-center flex-shrink-0 mt-1 text-gray-300">
                                <User size={16} />
                            </div>
                        )}
                    </div>
                ))}

                {/* Loading Indicator (When waiting for first token) */}
                {isStreaming && messages[messages.length - 1]?.role === 'user' && (
                    <div className="flex gap-4 justify-start animate-in fade-in duration-300">
                         <div className={`
                            w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 mt-1
                            ${modelMode === ModelMode.THINKING ? 'bg-brand-600' : 'bg-green-600'}
                        `}>
                            {modelMode === ModelMode.THINKING ? <BrainCircuit size={16} className="animate-pulse" /> : <Bot size={16} />}
                        </div>
                        <div className="flex items-center h-10">
                            <div className="typing-indicator flex gap-1 px-2">
                                <span className="w-2 h-2 bg-gray-500 rounded-full"></span>
                                <span className="w-2 h-2 bg-gray-500 rounded-full"></span>
                                <span className="w-2 h-2 bg-gray-500 rounded-full"></span>
                            </div>
                        </div>
                    </div>
                )}

                {/* Error Message */}
                {error && (
                    <div className="flex justify-center mt-4">
                        <div className="bg-red-900/20 border border-red-900/50 text-red-400 px-4 py-2 rounded-md text-sm flex items-center gap-2">
                            <AlertCircle size={16} />
                            {error}
                        </div>
                    </div>
                )}

                <div ref={messagesEndRef} className="h-4" />
            </div>
        </div>

        {/* Input Area */}
        <div className="p-4 bg-gray-900 border-t border-gray-800">
            <div className="max-w-3xl mx-auto relative">
                <textarea
                    ref={textareaRef}
                    value={input}
                    onChange={(e) => {
                        setInput(e.target.value);
                        adjustTextareaHeight();
                    }}
                    onKeyDown={handleKeyDown}
                    placeholder={modelMode === ModelMode.THINKING ? "Ask a complex question..." : "Message Gemini..."}
                    rows={1}
                    disabled={isStreaming}
                    className="w-full bg-gray-800 text-white rounded-xl pl-4 pr-12 py-3 focus:outline-none focus:ring-1 focus:ring-gray-600 resize-none max-h-[200px] shadow-lg scrollbar-hide"
                    style={{ minHeight: '50px' }}
                />
                <button
                    onClick={handleSend}
                    disabled={!input.trim() || isStreaming}
                    className={`
                        absolute right-2 bottom-2 p-2 rounded-lg transition-colors
                        ${!input.trim() || isStreaming 
                            ? 'bg-gray-700 text-gray-500 cursor-not-allowed' 
                            : 'bg-white text-gray-900 hover:bg-gray-200'}
                    `}
                >
                    <Send size={18} />
                </button>
            </div>
            <div className="text-center mt-2">
                <p className="text-[10px] text-gray-500">
                    Gemini can make mistakes. Check important info.
                </p>
            </div>
        </div>

      </div>
    </div>
  );
};

export default App;