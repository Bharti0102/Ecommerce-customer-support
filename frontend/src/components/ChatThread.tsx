import React from 'react';
import { Message } from '../lib/types';

interface ChatThreadProps {
  messages: Message[];
}

export const ChatThread: React.FC<ChatThreadProps> = ({ messages }) => {
  return (
    <div className="chat-thread" aria-live="polite" aria-label="Conversation thread">
      {messages.length === 0 ? (
        <div className="muted" style={{ fontSize: '13px' }}>
          No messages yet.
        </div>
      ) : (
        messages.map((msg) => {
          const isCustomer = msg.senderType === 'CUSTOMER';
          const isSystem = msg.senderType === 'SYSTEM';
          const cls = isSystem
            ? 'chat-msg chat-msg-system'
            : isCustomer
              ? 'chat-msg chat-msg-customer'
              : 'chat-msg chat-msg-agent';

          const senderLabel = isCustomer
            ? msg.sender?.name || 'Customer'
            : msg.senderType === 'AI'
              ? 'ShopSupport AI'
              : msg.senderType === 'STAFF'
                ? msg.sender?.name || 'Support Staff'
                : msg.senderType;

          return (
            <div key={msg.id} className={cls}>
              <div className="chat-meta">
                <span>{senderLabel}</span>
                <span className="tabular">
                  {new Date(msg.createdAt).toLocaleString()}
                </span>
              </div>
              <div>{msg.content}</div>
            </div>
          );
        })
      )}
    </div>
  );
};
