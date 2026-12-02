import { useEffect, useState } from "react";
import { AlertIcon } from "./icons";

const visibleMs = 6000;

type MessageAlertProps = {
  message: string;
};

export function MessageAlert({ message }: MessageAlertProps) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    setVisible(true);
    const timer = window.setTimeout(() => {
      setVisible(false);
    }, visibleMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [message]);

  if (!visible) {
    return null;
  }

  return (
    <p className="message-alert" role="alert">
      <AlertIcon />
      <span>{message}</span>
    </p>
  );
}
