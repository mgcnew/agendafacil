"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { capaUrl, comCapa } from "@/lib/capa";

export type LogoResult = { url: string } | { error: string };

const MAX_LOGO_BYTES = 3 * 1024 * 1024; // 3 MB

/** Confirma que o usuário logado é o dono do salão. Retorna o id do salão. */
async function assertOwner(
  slug: string,
): Promise<{ salonId: string } | { error: string }> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (!uid) return { error: "Não autenticado." };

  const { data: salon } = await supabase
    .from("salons")
    .select("id, owner_id")
    .eq("slug", slug)
    .single();
  if (!salon || salon.owner_id !== uid) {
    return { error: "Apenas o dono do salão pode alterar as imagens." };
  }
  return { salonId: salon.id };
}

/**
 * Faz upload da logo via servidor (admin client, ignora RLS) e grava logo_url.
 * Evita o problema de o upload do navegador chegar ao Storage como anônimo.
 */
export async function uploadLogo(
  slug: string,
  form: FormData,
): Promise<LogoResult> {
  const auth = await assertOwner(slug);
  if ("error" in auth) return auth;

  const file = form.get("file");
  if (!(file instanceof File)) return { error: "Arquivo inválido." };
  if (!file.type.startsWith("image/")) {
    return { error: "Selecione um arquivo de imagem (PNG, JPG…)." };
  }
  if (file.size > MAX_LOGO_BYTES) {
    return { error: "Imagem muito grande. Máximo 3 MB." };
  }

  try {
    const admin = createAdminClient();
    const ext = (file.name.split(".").pop() || "png").toLowerCase();
    const path = `${auth.salonId}.${ext}`;
    const bytes = Buffer.from(await file.arrayBuffer());

    const up = await admin.storage
      .from("logos")
      .upload(path, bytes, { upsert: true, contentType: file.type });
    if (up.error) return { error: up.error.message };

    const { data: pub } = admin.storage.from("logos").getPublicUrl(path);
    const url = `${pub.publicUrl}?v=${Date.now()}`;

    const { error } = await admin
      .from("salons")
      .update({ logo_url: url })
      .eq("id", auth.salonId);
    if (error) return { error: error.message };

    return { url };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Erro no envio da logo." };
  }
}

/** Remove a logo (zera logo_url). */
export async function removeLogo(slug: string): Promise<LogoResult> {
  const auth = await assertOwner(slug);
  if ("error" in auth) return auth;

  try {
    const admin = createAdminClient();
    const { error } = await admin
      .from("salons")
      .update({ logo_url: null })
      .eq("id", auth.salonId);
    if (error) return { error: error.message };
    return { url: "" };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Erro ao remover a logo." };
  }
}

// SVG fica de fora: a capa abre numa página pública e SVG pode carregar script.
const TIPOS_CAPA = ["image/webp", "image/jpeg", "image/png"];

/** Grava (ou tira) a capa em `salons.theme`, sem mexer no resto do tema. */
async function gravarCapa(salonId: string, capa: string | null): Promise<LogoResult> {
  const admin = createAdminClient();
  const { data, error: e1 } = await admin.from("salons").select("theme").eq("id", salonId).single();
  if (e1) return { error: e1.message };
  const theme = comCapa(data.theme, capa);
  const { error } = await admin.from("salons").update({ theme }).eq("id", salonId);
  if (error) return { error: error.message };
  return { url: capaUrl(theme) ?? "" };
}

/** Envia a foto de capa do link de agendamento. */
export async function uploadCapa(slug: string, form: FormData): Promise<LogoResult> {
  const auth = await assertOwner(slug);
  if ("error" in auth) return auth;

  const file = form.get("file");
  if (!(file instanceof File)) return { error: "Arquivo inválido." };
  if (!TIPOS_CAPA.includes(file.type)) return { error: "Envie uma foto em JPG, PNG ou WebP." };
  if (file.size > MAX_LOGO_BYTES) return { error: "Imagem muito grande. Tente uma foto menor." };

  try {
    // Sem extensão: trocar JPG por WebP reaproveita o mesmo arquivo.
    const path = `${auth.salonId}-capa`;
    const up = await createAdminClient()
      .storage.from("logos")
      .upload(path, Buffer.from(await file.arrayBuffer()), { upsert: true, contentType: file.type });
    if (up.error) return { error: up.error.message };
    return await gravarCapa(auth.salonId, `${path}?v=${Date.now()}`);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Erro no envio da capa." };
  }
}

/** Remove a capa: a página volta a abrir direto no cabeçalho. */
export async function removeCapa(slug: string): Promise<LogoResult> {
  const auth = await assertOwner(slug);
  if ("error" in auth) return auth;

  try {
    const res = await gravarCapa(auth.salonId, null);
    if ("error" in res) return res;
    // Se o arquivo sobrar, ninguém o vê: a página só mostra o que está no tema.
    await createAdminClient().storage.from("logos").remove([`${auth.salonId}-capa`]);
    return res;
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Erro ao remover a capa." };
  }
}
