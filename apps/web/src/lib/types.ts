// Formatos das respostas da API (docs/api/rotas.md). Os nomes dos campos são os da API.

export type Papel = "admin" | "member";
export type Pessoa = { id: number; name: string };

export type EmpresaAtiva = { id: number; name: string; role: Papel; is_suspended: boolean };

// GET /users/me, PUT /auth/company. O POST /auth/login devolve isto + token.
export type Conta = {
  id: number;
  name: string;
  email: string;
  created_at: string;
  active_company: EmpresaAtiva | null;
};
export type LoginResposta = Conta & { token: string };

// GET /companies
export type Empresa = { id: number; name: string; role: Papel; created_at: string };

export type Pagina<T> = { data: T[]; page: number; limit: number; total: number };
export type Lista<T> = { data: T[] };

export type Genero = { id: number; rawg_id: number; name: string };

export type Jogo = {
  id: number;
  rawg_id: number;
  name: string;
  released_at: string | null; // "AAAA-MM-DD"
  cover_url: string | null;
  description: string | null;
  rental_price: number | null; // mensalidade; null = não aluga
  sale_price: number | null; // vitalício; null = não vende
  owner: Pessoa;
  genres: { id: number; name: string }[];
  created_at: string;
};

// GET /rawg/games
export type ResultadoRawg = {
  rawg_id: number;
  name: string;
  released_at: string | null;
  cover_url: string | null;
  already_listed: boolean;
};
export type BuscaRawg = { data: ResultadoRawg[]; page: number; total: number };

export type StatusAluguel = "pending_payment" | "active" | "payment_overdue" | "returned";

export type Aluguel = {
  id: number;
  status: StatusAluguel;
  game: Pessoa; // { id, name } do jogo
  user: Pessoa; // quem alugou
  owner: Pessoa; // dono do jogo
  rental_price: number;
  loaned_at: string;
  returned_at: string | null;
  months_paid: number;
  paid_until: string | null;
  renewal_deadline: string | null;
};

export type Pagamento = {
  id: number;
  period_number: number;
  period_start: string;
  period_end: string;
  amount: number;
  paid_at: string;
  marked_by: Pessoa;
};

export type Compra = {
  id: number;
  game: Pessoa;
  user: Pessoa;
  owner: Pessoa;
  sale_price: number;
  loan_id: number | null;
  purchased_at: string;
};

export type Membro = {
  user_id: number;
  name: string;
  email: string;
  role: Papel;
  is_suspended: boolean;
  joined_at: string;
};

// GET /games/ranking
export type ItemRanking = {
  position: number;
  total: number;
  game: Pick<Jogo, "id" | "name" | "cover_url" | "rental_price" | "sale_price" | "owner">;
};
export type Ranking = { days: number; most_purchased: ItemRanking[]; most_rented: ItemRanking[] };

// O que toda Server Action de escrita devolve para a tela.
// campos: erros de validação (400) por campo, para mostrar junto do campo certo.
export type Resultado = { ok: boolean; mensagem: string; campos?: Record<string, string> };
