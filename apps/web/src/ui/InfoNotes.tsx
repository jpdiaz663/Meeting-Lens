import type { ReactNode } from "react";
import { ReloadIcon } from "./icons";

type InfoNote = {
  id: string;
  icon: ReactNode;
  text: string;
};

const notes: InfoNote[] = [
  {
    id: "keep-page",
    icon: <ReloadIcon />,
    text: "Do not reload the page, or you will lose your transcript.",
  },
];

export function InfoNotes() {
  return (
    <section className="info-notes" aria-labelledby="info-notes-title">
      <h2 id="info-notes-title">Information</h2>
      <ul>
        {notes.map((note) => (
          <li key={note.id}>
            {note.icon}
            <p>{note.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
