/** Возможности адаптера. UI показывает только то, что адаптер реально умеет и что проверено. */
export type Capability = "link_out" | "product_search" | "prices" | "availability" | "cart_link" | "cart_api" | "checkout";

export interface StoreProduct {
  externalId: string;
  title: string;
  priceKopecks: number | null;
  packageAmount: number | null;
  packageUnit: "g" | "ml" | "pcs" | null;
  url: string | null;
  imageUrl: string | null;
  rating: number | null;
}

export interface CartLine { externalId: string; quantity: number; query: string }

export interface StoreAdapter {
  code: string;
  capabilities(): Capability[];
  /** Проверка доступности интеграции (для админки). Не должна изображать успех. */
  healthCheck(): Promise<{ ok: boolean; message: string; capabilities: Capability[] }>;
  searchProducts?(query: string, limit: number): Promise<StoreProduct[]>;
  createCartLinks?(lines: CartLine[]): Promise<string[]>;
}
