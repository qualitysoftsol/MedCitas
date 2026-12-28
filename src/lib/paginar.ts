// Supabase devuelve como máximo 1.000 filas por consulta (max_rows de la API).
// Una lista que pueda crecer más allá de eso se trae por páginas, para que no
// se corte sin aviso.

const TAM_PAGINA = 1000;

type Pagina<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/**
 * Trae todas las filas de una consulta, página por página. `consulta` debe
 * crear la consulta desde cero en cada llamada y tener un orden estable (con
 * una columna única al final, como `id`), para que las páginas no se crucen.
 */
export async function traerTodo<T>(
  consulta: () => { range: (desde: number, hasta: number) => Pagina<T> },
): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += TAM_PAGINA) {
    const { data, error } = await consulta().range(desde, desde + TAM_PAGINA - 1);
    if (error) throw error;
    const pagina = data ?? [];
    filas.push(...pagina);
    if (pagina.length < TAM_PAGINA) return filas;
  }
}
