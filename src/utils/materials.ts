import React from 'react';
import {
  BINDING_COLOR_STYLES,
  BindingColor,
  BindingMaterial,
} from '../types';
import leatherTerracottaImg from '../assets/images/leather_terracotta_1796412495769.jpg';
import linenClothImg from '../assets/images/linen_cloth_1796412566573.jpg';
import buckramSlateImg from '../assets/images/buckram_slate_1796412534554.jpg';
import kraftOchreImg from '../assets/images/kraft_ochre_1796412497539.jpg';
import oakPlankImg from '../assets/images/oak_plank_1796412498207.jpg';

export const DEFAULT_MATERIAL_BY_COLOR: Record<BindingColor, BindingMaterial> = {
  terracotta: 'leather',
  sage: 'linen',
  ochre: 'kraft',
  slate: 'buckram',
  plum: 'leather',
  teal: 'buckram',
  cream: 'kraft',
};

const MATERIAL_PHOTO_MAP: Record<Exclude<BindingMaterial, 'smooth'>, string> = {
  leather: leatherTerracottaImg,
  linen: linenClothImg,
  buckram: buckramSlateImg,
  kraft: kraftOchreImg,
};

const NATIVE_MATCH_PAIR: Record<BindingColor, Exclude<BindingMaterial, 'smooth'> | null> = {
  terracotta: 'leather',
  sage: 'linen',
  ochre: 'kraft',
  slate: 'buckram',
  plum: null,
  teal: null,
  cream: null,
};

const COLOR_HEX_MAP: Record<BindingColor, string> = {
  terracotta: '#98391D',
  sage: '#2F5D50',
  ochre: '#B87A24',
  slate: '#374B63',
  plum: '#6B3A4E',
  teal: '#00616B',
  cream: '#F4ECE2',
};

export function getEffectiveBindingMaterial(
  color: BindingColor,
  explicit?: BindingMaterial
): BindingMaterial {
  return explicit || DEFAULT_MATERIAL_BY_COLOR[color] || 'leather';
}

export function getSpinePhotoStyle(
  color: BindingColor,
  material?: BindingMaterial,
  coverPhotoDataUrl?: string
): React.CSSProperties {
  if (coverPhotoDataUrl) {
    return {
      backgroundImage: `linear-gradient(180deg, rgba(20, 14, 12, 0.14), rgba(20, 14, 12, 0.24)), url(${coverPhotoDataUrl})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  }

  const effectiveMaterial = getEffectiveBindingMaterial(color, material);
  if (effectiveMaterial === 'smooth') {
    return {
      backgroundColor: COLOR_HEX_MAP[color] || BINDING_COLOR_STYLES[color].accentHex,
    };
  }

  const photoUrl = MATERIAL_PHOTO_MAP[effectiveMaterial];
  const isNativeMatch = NATIVE_MATCH_PAIR[color] === effectiveMaterial;
  const baseColor = COLOR_HEX_MAP[color] || BINDING_COLOR_STYLES[color].accentHex;

  return {
    backgroundColor: baseColor,
    backgroundImage: `url(${photoUrl})`,
    backgroundSize: 'cover',
    backgroundPosition: effectiveMaterial === 'linen' ? '72% center' : 'center',
    backgroundBlendMode: isNativeMatch ? 'normal' : 'soft-light',
  };
}

export function getOakPlankTopStyle(): React.CSSProperties {
  return {
    backgroundColor: '#D8BA9B',
    backgroundImage: `linear-gradient(180deg, rgba(255, 250, 244, 0.28) 0%, rgba(255, 255, 255, 0) 45%, rgba(44, 28, 18, 0.22) 100%), url(${oakPlankImg})`,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
  };
}

export function getOakPlankEdgeStyle(): React.CSSProperties {
  return {
    backgroundColor: '#9F7C5B',
    backgroundImage: `linear-gradient(180deg, rgba(58, 37, 22, 0.45) 0%, rgba(36, 22, 14, 0.65) 100%), url(${oakPlankImg})`,
    backgroundSize: 'cover',
    backgroundPosition: 'center bottom',
  };
}
