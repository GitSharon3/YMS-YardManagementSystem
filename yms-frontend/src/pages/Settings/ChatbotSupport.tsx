import { useState, useRef, useEffect } from 'react';
import './ChatbotSupport.css';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  isLoading?: boolean;
}

export interface SuggestedPrompt {
  id: string;
  label: string;
  prompt: string;
}

const SUGGESTED_PROMPTS: SuggestedPrompt[] = [
  { id: '1', label: '📅 Schedule appointment', prompt: 'How do I schedule a new vehicle appointment?' },
  { id: '2', label: '🚪 Check gate status', prompt: 'How can I check current gate operations status?' },
  { id: '3', label: '📊 Generate reports', prompt: 'How do I generate yard utilization reports?' },
  { id: '4', label: '🚛 Manage docks', prompt: 'How do I assign a vehicle to a dock?' },
  { id: '5', label: '🚗 Vehicle tracking', prompt: 'How do I track a vehicle in the yard?' },
  { id: '6', label: '✅ Check-in/out', prompt: 'How do I process vehicle check-in and check-out?' },
  { id: '7', label: '📍 Yard map', prompt: 'How do I use the yard map to find vehicle locations?' },
  { id: '8', label: '⚠️ Troubleshooting', prompt: 'What should I do if a vehicle is delayed?' },
  { id: '9', label: '👤 Driver info', prompt: 'How do I view and update driver information?' },
  { id: '10', label: '🔔 Notifications', prompt: 'How do I set up appointment reminders?' },
  { id: '11', label: '📈 Analytics', prompt: 'What reports are available in the system?' },
  { id: '12', label: '🎯 Yard tasks', prompt: 'How do I create and manage yard tasks?' },
];

export function ChatbotSupport() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: 'Hello! I\'m your YMS AI Assistant. I can help you with workflows, troubleshooting, and feature usage. What can I help you with today?',
      timestamp: new Date(),
    },
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const generateId = () => `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

  const handleSendMessage = async (content: string) => {
    if (!content.trim() || isLoading) return;

    const userMessage: ChatMessage = {
      id: generateId(),
      role: 'user',
      content: content.trim(),
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputValue('');
    setIsLoading(true);

    // Add loading message
    const loadingId = generateId();
    setMessages((prev) => [
      ...prev,
      { id: loadingId, role: 'assistant', content: '', timestamp: new Date(), isLoading: true },
    ]);

    try {
      // TODO: Integrate Gemini API here
      // const response = await fetch('/api/chat', {
      //   method: 'POST',
      //   headers: { 'Content-Type': 'application/json' },
      //   body: JSON.stringify({ message: content }),
      // });
      // const data = await response.json();

      // Simulate API delay for now
      await new Promise((resolve) => setTimeout(resolve, 1500));

      // Placeholder response - replace with actual Gemini API response
      const placeholderResponse = getPlaceholderResponse(content);

      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === loadingId
            ? { ...msg, content: placeholderResponse, isLoading: false }
            : msg
        )
      );
    } catch (error) {
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === loadingId
            ? {
                ...msg,
                content: 'Sorry, I encountered an error. Please try again later.',
                isLoading: false,
              }
            : msg
        )
      );
    } finally {
      setIsLoading(false);
    }
  };

  const getPlaceholderResponse = (query: string): string => {
    const lowerQuery = query.toLowerCase();
    if (lowerQuery.includes('appointment') || lowerQuery.includes('schedule')) {
      return '📅 **Scheduling Appointments:**\n\n1. Navigate to **Appointments** in the left sidebar\n2. Click the **"+ Add Appointment"** button\n3. Fill in vehicle details (Truck ID, Driver info)\n4. Select preferred time slot and dock assignment\n5. Choose cargo type and priority level\n6. Add any special notes or instructions\n7. Click **Save** to confirm\n\nThe system will automatically send notifications to relevant parties.';
    }
    if (lowerQuery.includes('gate') || lowerQuery.includes('check in') || lowerQuery.includes('check out')) {
      return '🚪 **Gate Operations:**\n\nAccess the **Gate Operations** section to:\n- View real-time queue status\n- Process vehicle check-ins with QR/barcode scanning\n- Handle check-outs with automatic documentation\n- Manage gate assignments and staffing\n- View historical gate activity logs\n\nGate staff can quickly process vehicles using the streamlined check-in/check-out workflow.';
    }
    if (lowerQuery.includes('report') || lowerQuery.includes('analytics')) {
      return '📊 **Reports & Analytics:**\n\nAvailable reports include:\n- **Yard Utilization** - Space efficiency metrics\n- **Vehicle Throughput** - Processing times and volumes\n- **Dock Efficiency** - Loading/unloading performance\n- **Gate Activity** - Traffic flow analysis\n- **Custom Date Ranges** - Flexible reporting periods\n\nAccess via **Reports & Analytics** in the sidebar. Export to PDF or Excel format.';
    }
    if (lowerQuery.includes('dock') || lowerQuery.includes('bay')) {
      return '🚛 **Dock Management:**\n\nThe **Dock Management** module allows you to:\n- View real-time dock availability\n- Assign vehicles to available docks\n- Track loading/unloading times\n- Monitor dock maintenance schedules\n- Manage dock priority assignments\n- View dock utilization statistics\n\nClick on any dock to see current status and assigned vehicles.';
    }
    if (lowerQuery.includes('vehicle') || lowerQuery.includes('truck')) {
      return '🚗 **Vehicle Management:**\n\nThe **Vehicles** section provides:\n- Complete vehicle registry with details\n- Current status tracking (In Yard, Loading, Completed)\n- Driver assignment information\n- Historical movement data\n- Vehicle type filtering\n- Document management\n\nUse filters to find vehicles by status, type, or date range.';
    }
    if (lowerQuery.includes('track') || lowerQuery.includes('location') || lowerQuery.includes('yard map')) {
      return '📍 **Vehicle Tracking & Yard Map:**\n\nThe **Yard Map** provides a visual representation of:\n- Vehicle locations in real-time\n- Available parking spots\n- Zone assignments\n- Vehicle status indicators\n\nClick on any vehicle icon to see details or use the search function to locate specific vehicles quickly.';
    }
    if (lowerQuery.includes('driver')) {
      return '👤 **Driver Information:**\n\nTo manage driver details:\n- View assigned drivers in the **Vehicles** section\n- Access driver contact info and verification status\n- See driver appointment history\n- Update driver assignments\n\nDrivers can also view their own profile and assigned vehicles through the **Settings** page.';
    }
    if (lowerQuery.includes('notification') || lowerQuery.includes('reminder')) {
      return '🔔 **Notifications & Reminders:**\n\nConfigure alerts in **Settings > Notifications**:\n- Email alerts for important events\n- Browser push notifications\n- Appointment reminders\n- Gate activity notifications\n- Weekly summary reports\n\nCustomize which events trigger notifications based on your role.';
    }
    if (lowerQuery.includes('task') || lowerQuery.includes('yard task')) {
      return '🎯 **Yard Task Management:**\n\nCreate and manage tasks in **Yard Tasks**:\n- Assign tasks to specific yard personnel\n- Set priorities and deadlines\n- Track task completion status\n- View task history and performance\n- Link tasks to specific vehicles or appointments\n\nTasks help coordinate yard operations efficiently.';
    }
    if (lowerQuery.includes('troubleshoot') || lowerQuery.includes('delay') || lowerQuery.includes('problem')) {
      return '⚠️ **Troubleshooting Common Issues:**\n\n**Vehicle Delays:**\n- Check appointment status in the Appointments section\n- Contact the driver via listed phone number\n- Reschedule if necessary with proper documentation\n\n**System Issues:**\n- Clear browser cache and reload\n- Check internet connection\n- Contact support if issues persist\n\nFor urgent issues, use the **AI Assistant** or contact system administrator.';
    }
    return `I understand you're asking about "${query}".\n\nI'm your YMS AI Assistant trained to help with yard management operations. I can assist with:\n- Appointment scheduling and management\n- Gate operations and check-in/out procedures\n- Vehicle tracking and yard mapping\n- Dock management and assignments\n- Report generation and analytics\n- Driver information and assignments\n- Yard task coordination\n\nCould you provide more specific details about what you'd like help with?`;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage(inputValue);
    }
  };

  const handlePromptClick = (prompt: SuggestedPrompt) => {
    handleSendMessage(prompt.prompt);
  };

  const clearConversation = () => {
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content: 'Hello! I\'m your YMS AI Assistant. I can help you with workflows, troubleshooting, and feature usage. What can I help you with today?',
        timestamp: new Date(),
      },
    ]);
    inputRef.current?.focus();
  };

  const formatTime = (date: Date) => {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: 'numeric',
      hour12: true,
    }).format(date);
  };

  return (
    <div className="chatbotContainer">
      <div className="chatbotHeader">
        <div className="chatbotHeaderInfo">
          <div className="chatbotAvatar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 2a3 3 0 0 1 3 3v1h-6V5a3 3 0 0 1 3-3z" />
              <path d="M19 9v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V9" />
              <path d="M8 9V7a4 4 0 0 1 8 0v2" />
              <path d="M12 14v.01" />
              <path d="M12 17v.01" />
            </svg>
          </div>
          <div className="chatbotHeaderText">
            <div className="chatbotTitle">YMS AI Assistant</div>
            <div className="chatbotStatus">
              <span className="chatbotStatusDot"></span>
              Ready to help
            </div>
          </div>
        </div>
        <button className="chatbotClearBtn" onClick={clearConversation} title="Clear conversation">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
          </svg>
        </button>
      </div>

      <div className="chatbotMessages">
        {messages.map((message) => (
          <div
            key={message.id}
            className={`chatbotMessage ${message.role === 'user' ? 'chatbotMessageUser' : 'chatbotMessageAssistant'}`}
          >
            <div className="chatbotMessageAvatar">
              {message.role === 'user' ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 2a3 3 0 0 1 3 3v1h-6V5a3 3 0 0 1 3-3z" />
                  <path d="M19 9v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V9" />
                  <path d="M8 9V7a4 4 0 0 1 8 0v2" />
                  <path d="M12 14v.01" />
                  <path d="M12 17v.01" />
                </svg>
              )}
            </div>
            <div className="chatbotMessageContent">
              <div className="chatbotMessageBubble">
                {message.isLoading ? (
                  <div className="chatbotLoading">
                    <span></span>
                    <span></span>
                    <span></span>
                  </div>
                ) : (
                  <div className="chatbotMessageText">{message.content}</div>
                )}
              </div>
              <div className="chatbotMessageTime">{formatTime(message.timestamp)}</div>
            </div>
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      <div className="chatbotSuggestions">
        <div className="chatbotSuggestionsHeader">
          <span className="chatbotSuggestionsIcon">⚡</span>
          <span className="chatbotSuggestionsTitle">Quick Suggestions</span>
        </div>
        <div className="chatbotSuggestionsGrid">
          {SUGGESTED_PROMPTS.map((prompt) => (
            <button
              key={prompt.id}
              className="chatbotSuggestionChip"
              onClick={() => handlePromptClick(prompt)}
              disabled={isLoading}
              title={prompt.prompt}
            >
              {prompt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="chatbotInputArea">
        <div className="chatbotInputWrapper">
          <textarea
            ref={inputRef}
            className="chatbotInput"
            placeholder="Ask about workflows, troubleshooting, or features..."
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            disabled={isLoading}
          />
          <button
            className="chatbotSendBtn"
            onClick={() => handleSendMessage(inputValue)}
            disabled={!inputValue.trim() || isLoading}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
            </svg>
          </button>
        </div>
        
        
      </div>
    </div>
  );
}
