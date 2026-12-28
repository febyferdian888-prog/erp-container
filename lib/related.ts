/** Documents connected to the one on screen, shown as buttons beside its title. */
export interface RelatedDoc {
  label: string;
  note?: string;
  href: string;
}

export interface RelatedGroup {
  label: string;
  /** What the button shows: usually how many documents there are. */
  figure: string;
  docs: RelatedDoc[];
  /** List page holding all of them. */
  all?: string;
}
