import React from 'react';

/**
 * Logo "Benfeitor da Paz" — pomba com ramo de oliveira.
 *
 * Usa o arquivo de imagem oficial da marca (fornecido pelo usuário),
 * recortado e com fundo transparente — não é um desenho recriado.
 * Arquivos-fonte: /public/brand/dove-brown.png e /public/brand/dove-white.png
 *
 * Uso:
 *   <Logo className="w-8 h-8" />                     // pomba marrom (fundos claros/dourados)
 *   <Logo className="w-8 h-8" variant="onDark" />     // pomba branca (fundos marrom/escuros)
 */
interface LogoProps {
  className?: string;
  /** 'onLight' = pomba marrom (padrão) | 'onDark' = pomba branca (para fundos escuros) */
  variant?: 'onLight' | 'onDark';
}

const Logo: React.FC<LogoProps> = ({ className = 'w-8 h-8', variant = 'onLight' }) => {
  const src = variant === 'onDark' ? '/brand/dove-white.png' : '/brand/dove-brown.png';

  return (
    <img
      src={src}
      alt="Benfeitor da Paz"
      className={className}
      style={{ objectFit: 'contain' }}
      draggable={false}
    />
  );
};

export default Logo;
