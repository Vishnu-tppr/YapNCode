import javaSvg from '../assets/icons/java.svg';
import pythonSvg from '../assets/icons/python.svg';
import cSvg from '../assets/icons/c.svg';
import cppSvg from '../assets/icons/cpp.svg';
import jsSvg from '../assets/icons/javascript.svg';
import htmlSvg from '../assets/icons/html.svg';
import cssSvg from '../assets/icons/css.svg';
import jsonSvg from '../assets/icons/json.svg';
import docSvg from '../assets/icons/document.svg';
import folderSvg from '../assets/icons/folder-base.svg';
import yapncodeLogoSvg from '../assets/icons/yapncode-logo-animated.svg';
import antigravityLogoSvg from '../assets/icons/antigravity-logo.svg';

export const MATERIAL_ICONS: Record<string, string> = {
  java: javaSvg,
  python: pythonSvg,
  c: cSvg,
  cpp: cppSvg,
  javascript: jsSvg,
  html: htmlSvg,
  css: cssSvg,
  json: jsonSvg,
  document: docSvg,
  folder: folderSvg
};

export const BRAND_ICONS = {
  yapncode: yapncodeLogoSvg,
  antigravity: antigravityLogoSvg
} as const;

export function getMaterialIconUrl(key: string): string {
  return MATERIAL_ICONS[key] ?? docSvg;
}
