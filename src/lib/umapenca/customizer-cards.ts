export type CreateYourOwnCard = {
  id: string;
  href: string;
  title: string;
  description?: string;
  image: { src: string; width: number; height: number; variants?: { w: number; src: string }[]; alt: string };
  /** The button's words when the card says them itself ("Personalizar", "Solicitar"); absent = the page's own. */
  cta?: string;
  /** The model's price ("R$ 129,90"; the promotional one inside a promotion), shown like a product's; absent = no price on the card. */
  price?: string;
  /** Inside a promotion, the normal price, struck out before `price`. */
  fullPrice?: string;
};
