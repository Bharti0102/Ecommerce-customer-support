import React from 'react';
import { Check, Clock, XCircle } from 'lucide-react';
import { formatINR } from '../lib/api';
import { Refund } from '../lib/types';

export const RefundTimeline: React.FC<{ refund: Refund }> = ({ refund }) => {
  const status = refund.status;
  const isRejected = status === 'REJECTED';
  const isFailed = status === 'FAILED';
  const isEscalated = status === 'ESCALATED' || status === 'PENDING_REVIEW';
  const isApproved = status === 'APPROVED' || status === 'PROCESSED';
  const isProcessed = status === 'PROCESSED';

  return (
    <div className="stack" style={{ gap: '10px' }}>
      <div className="row-between">
        <span className="label" style={{ margin: 0 }}>
          Refund progress
        </span>
        <span className="amount" style={{ fontWeight: 600 }}>
          {formatINR(refund.amount)}
        </span>
      </div>
      <div className="timeline">
        <div className="timeline-step done">
          <span>1. Requested</span>
          <Check size={14} aria-hidden="true" />
        </div>
        <div
          className={`timeline-step ${
            isEscalated ? 'warn' : isApproved || isRejected || isFailed ? 'done' : ''
          }`}
        >
          <span>2. Under review {status === 'ESCALATED' ? '(Escalated)' : ''}</span>
          <Clock size={14} aria-hidden="true" />
        </div>
        <div
          className={`timeline-step ${
            isRejected ? 'fail' : isApproved || isFailed ? 'done' : ''
          }`}
        >
          <span>3. {isRejected ? 'Rejected' : 'Approved'}</span>
          {isRejected ? (
            <XCircle size={14} aria-hidden="true" />
          ) : (
            <Check size={14} aria-hidden="true" />
          )}
        </div>
        <div
          className={`timeline-step ${
            isFailed ? 'fail' : isProcessed ? 'done' : ''
          }`}
        >
          <span>
            4. {isFailed ? 'Execution failed' : isProcessed ? 'Processed' : 'Awaiting execution'}
          </span>
          {isFailed ? (
            <XCircle size={14} aria-hidden="true" />
          ) : (
            <Check size={14} aria-hidden="true" />
          )}
        </div>
      </div>
      {refund.paymentRef && (
        <div className="muted" style={{ fontSize: '12px' }}>
          Payment reference:{' '}
          <span className="folio" style={{ color: 'var(--text-primary)' }}>
            {refund.paymentRef}
          </span>
        </div>
      )}
    </div>
  );
};
