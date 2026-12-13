import React, { useCallback, useEffect, useState } from 'react';

interface CypherTitleProps {
  text: string;
  className?: string;
  scrambleOnHover?: boolean;
  enabled?: boolean;
}

const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$_-<>[]/\\';

export const CypherTitle: React.FC<CypherTitleProps> = ({
  text,
  className = '',
  scrambleOnHover = true,
  enabled = true,
}) => {
  const [displayVal, setDisplayVal] = useState(text);
  const [isScrambling, setIsScrambling] = useState(false);

  const scramble = useCallback(() => {
    if (!enabled || isScrambling) return;
    setIsScrambling(true);
    let iteration = 0;

    const interval = window.setInterval(() => {
      setDisplayVal(
        text
          .split('')
          .map((char, index) => {
            if (char === ' ') return ' ';
            if (index < iteration) {
              return text[index];
            }
            return CHARS[Math.floor(Math.random() * CHARS.length)];
          })
          .join('')
      );

      if (iteration >= text.length) {
        window.clearInterval(interval);
        setIsScrambling(false);
      }
      iteration += 1 / 2;
    }, 30);
  }, [enabled, isScrambling, text]);

  useEffect(() => {
    if (!enabled) {
      setDisplayVal(text);
      return;
    }
    scramble();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, enabled]);

  return (
    <span
      onMouseEnter={() => {
        if (enabled && scrambleOnHover) scramble();
      }}
      className={`inline-block cursor-default tracking-wider ${className}`}
    >
      {displayVal}
    </span>
  );
};
