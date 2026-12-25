import React from "react";

/** O texto como ele escreveu, com os endereços clicáveis. */
export default function EntryText({ children }: { children: string }) {
  return (
    <>
      {children.split(/(https?:\/\/[^\s]+)/).map((part, index) =>
        index % 2 ? (
          <a key={index} className="pn-link" href={part} target="_blank" rel="noopener noreferrer">
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </>
  );
}
