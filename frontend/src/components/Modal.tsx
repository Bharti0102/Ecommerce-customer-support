import React from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  title: string;
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({ title, open, onClose, children }) => {
  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal-box">
        <div className="panel-header">
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button
            type="button"
            className="btn"
            onClick={onClose}
            aria-label="Close modal"
            style={{ minHeight: '36px', padding: '4px 8px' }}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};
