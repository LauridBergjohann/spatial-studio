import { localize, privateUrl, type Fields, type Locale, type Asset } from './content.ts';

// Split a shared value lazily. Removing a dark rendition must not invent one in the other language.
export function setPicture(image: Fields, locale: Locale, dark: boolean, asset?: Asset, both = false) {
  function set(key: string, value: number | string) {
    const pair = { de: localize(image[key], 'de') ?? '', en: localize(image[key], 'en') ?? '' };
    pair[locale] = value;
    if (both || pair.de === pair.en) image[key] = value;
    else image[key] = pair;
  }
  if (!asset && !dark) return;
  set(dark ? 'srcDark' : 'src', asset ? privateUrl(asset.id) : '');
  if (image.srcDark === '') delete image.srcDark;
  if (!dark && asset) {
    set('width', asset.width);
    set('height', asset.height);
  }
}
