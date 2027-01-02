export type Role = "cliente" | "vendedor" | "admin";

export type Profile = {
  id: string;
  role: Role;
  full_name: string;
  avatar_url: string | null;
  phone: string | null;
  address: string | null;
  address_lat: number | null;
  address_lng: number | null;
  has_store: boolean;
  store_name: string | null;
  store_address: string | null;
  store_lat: number | null;
  store_lng: number | null;
  delivers: boolean;
  account_status: "activo" | "suspendido" | "baneado";
  suspended_until: string | null;
  sanction_note: string | null;
  stripe_account_id: string | null;
  stripe_ready: boolean;
  created_at: string;
};

export type Listing = {
  id: string;
  seller_id: string;
  name: string;
  brand: string;
  summary: string;
  description: string;
  notes: string[];
  seasons: string[];
  ml: number;
  price: number;
  stock: number;
  images: string[];
  authenticity_status: "pendiente" | "verificado" | "rechazado";
  created_at: string;
  seller_name: string;
  store_name: string | null;
  seller_avatar: string | null;
  has_store: boolean;
  store_address: string | null;
  delivers: boolean;
  seller_rating: number | null;
  seller_reviews: number;
  rating: number | null;
  review_count: number;
  accepts_card: boolean;
  store_lat: number | null;
  store_lng: number | null;
};

export type Product = {
  id: string;
  seller_id: string;
  name: string;
  brand: string;
  summary: string;
  description: string;
  notes: string[];
  seasons: string[];
  ml: number;
  price: number;
  stock: number;
  images: string[];
  batch_code: string | null;
  proof_path: string | null;
  authenticity_status: "pendiente" | "verificado" | "rechazado";
  is_active: boolean;
  created_at: string;
};

export type Order = {
  id: string;
  buyer_id: string;
  seller_id: string;
  product_id: string | null;
  product_name: string;
  product_image: string | null;
  buyer_name: string | null;
  buyer_phone: string | null;
  seller_name: string | null;
  seller_phone: string | null;
  quantity: number;
  unit_price: number;
  total: number;
  delivery_method: "recoger" | "domicilio";
  delivery_address: string | null;
  dest_lat: number | null;
  dest_lng: number | null;
  payment_method: "paypal" | "tarjeta" | "efectivo";
  status: "pendiente" | "vendido" | "entregado" | "cancelado";
  payment_status: "no_aplica" | "pendiente" | "pagado" | "reembolsado";
  commission_rate: number;
  commission_amount: number;
  seller_amount: number | null;
  created_at: string;
  delivered_at: string | null;
};

export type Report = {
  id: string;
  reporter_id: string;
  reported_user_id: string;
  product_id: string | null;
  order_id: string | null;
  reason: string;
  description: string;
  status: "pendiente" | "en_revision" | "resuelto" | "descartado";
  admin_note: string | null;
  created_at: string;
};

export const SEASONS = ["primavera", "verano", "otoño", "invierno"];

export const REPORT_REASONS: Record<string, string> = {
  producto_falso: "Perfume falso",
  producto_danado: "Perfume dañado o diferente",
  problema_vendedor: "Problema con el vendedor",
  entrega_tarde: "El comprador llegó tarde",
  no_entregado: "Nunca llegó / no se presentó",
  robo: "Robo",
  problema_comprador: "Problema con el comprador",
  otro: "Otro",
};

export const BUYER_REASONS = ["producto_falso", "producto_danado", "problema_vendedor", "no_entregado", "otro"];
export const SELLER_REASONS = ["entrega_tarde", "no_entregado", "robo", "problema_comprador", "otro"];

export const REPORT_STATUS: Record<string, string> = {
  pendiente: "Pendiente",
  en_revision: "En revisión del administrador",
  resuelto: "Resuelto",
  descartado: "Descartado",
};

export const ORDER_STATUS: Record<string, string> = {
  pendiente: "Pendiente",
  vendido: "Vendido",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

// Comisión de la página sobre los pagos con tarjeta (igual que card_commission_rate() en la base).
export const CARD_COMMISSION = 0.12;

export const PAYMENT_STATUS: Record<string, string> = {
  pendiente: "Pago pendiente",
  pagado: "Pagado",
  reembolsado: "Reembolsado",
};

export const PAYMENT_LABEL: Record<string, string> = {
  paypal: "PayPal",
  tarjeta: "Tarjeta",
  efectivo: "Efectivo",
};

export function money(n: number) {
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(Number(n));
}

export type Chat = {
  id: string;
  other_id: string;
  other_name: string;
  other_avatar: string | null;
  i_am_seller: boolean;
  product_id: string | null;
  product_name: string | null;
  last_body: string | null;
  last_message_at: string | null;
  unread: number;
};

export type ChatMessage = { id: number; sender_id: string; body: string; created_at: string };
