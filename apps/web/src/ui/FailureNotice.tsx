import { AlertIcon } from "./icons";

type FailureNoticeProps = {
  status?: string;
  summary: string;
  impact: string;
  action: string;
};

export function FailureNotice({ status, summary, impact, action }: FailureNoticeProps) {
  return (
    <section className="failure-notice" role="alert">
      <div className="failure-notice-head">
        <span className="failure-notice-mark">
          <AlertIcon />
        </span>
        <div className="failure-notice-title">
          {status !== undefined && status.length > 0 && (
            <p className="failure-notice-status" role="status">
              {status}
            </p>
          )}
          <p className="failure-notice-summary">{summary}</p>
        </div>
      </div>
      <p className="failure-notice-impact">{impact}</p>
      <p className="failure-notice-action">{action}</p>
    </section>
  );
}
