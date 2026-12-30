import { extractSectionText, type SectionData } from '@page-sections/core';

export function searchBody(sections: SectionData[]) {
  return extractSectionText(sections, { metadata: true, actions: true, code: true });
}
