import React from 'react';

/**
 * Logo "Benfeitor da Paz" — pomba com ramo de oliveira.
 * Componente SVG puro (sem imagens externas), então continua leve
 * e nítido em qualquer tamanho/tela.
 *
 * Uso:
 *   <Logo className="w-8 h-8" color="#5D4037" />
 *   <Logo className="w-8 h-8" variant="onDark" /> // pomba branca (para fundos escuros)
 */
interface LogoProps {
  className?: string;
  /** 'onLight' = pomba marrom (padrão, para fundos claros/dourados) | 'onDark' = pomba branca (para fundos marrom/escuros) */
  variant?: 'onLight' | 'onDark';
}

const Logo: React.FC<LogoProps> = ({ className = 'w-8 h-8', variant = 'onLight' }) => {
  const fill = variant === 'onDark' ? '#FFFFFF' : '#5D4037';

  return (
    <svg viewBox="0 0 120 90" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Benfeitor da Paz">
      <g transform="translate(18,0)">
        <path
          fill={fill}
          d="M 8 52 Q 25 38 46 42 Q 66 46 82 62 Q 60 60 46 66 Q 30 72 14 66 Q 6 62 8 52 Z"
        />
        <path
          fill={fill}
          d="M 28 44 Q 40 20 66 8 Q 90 20 94 46 Q 74 40 58 42 Q 42 44 28 44 Z"
        />
        <circle cx="14" cy="50" r="7.5" fill={fill} />
        <path fill={fill} d="M 7 49 L -6 52 L 7 55 Z" />
        <g fill={fill}>
          <ellipse cx="-11" cy="55" rx="3.6" ry="1.7" transform="rotate(25 -11 55)" />
          <ellipse cx="-16" cy="58.5" rx="3.1" ry="1.4" transform="rotate(32 -16 58.5)" />
        </g>
        <path stroke={fill} strokeWidth="1.4" fill="none" strokeLinecap="round" d="M -6 52 C -12 54 -17 56.5 -20 59.5" />
      </g>
    </svg>
  );
};

export default Logo;
