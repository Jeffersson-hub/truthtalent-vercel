// deps.ts
export { serve } from "https://deno.land/std@0.177.0/http/server.ts";
export { createClient } from "https://esm.sh/@supabase/supabase-js@2";
export type { Request } from "https://deno.land/std@0.177.0/http/server.ts";
export { PDFParser } from "https://esm.sh/pdf-parse";

// index.ts
import { serve } from "./deps.ts";
import { createClient } from "./deps.ts";
import type { Request } from "./deps.ts";
import { PDFParser } from "./deps.ts";

// Configuration CORS
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

// Fonction pour nettoyer le texte
function cleanText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/[^\w\sàâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ-]/g, '')
    .trim();
}

// Fonction pour extraire les emails
function extractEmails(text: string): string[] {
  const emailRegex = /([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\.[a-zA-Z0-9_-]+)/gi;
  return [...text.matchAll(emailRegex)].map(match => match[1]);
}

// Fonction principale
serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('OK', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Méthode non autorisée' }), {
      status: 405,
      headers: corsHeaders
    });
  }

  try {
    const { file_url, offer_id, user_id, user_name, user_email } = await req.json();

    if (!file_url) {
      return new Response(JSON.stringify({ error: 'URL du fichier manquante' }), {
        status: 400,
        headers: corsHeaders
      });
    }

    // Télécharger le fichier
    const response = await fetch(file_url);
    if (!response.ok) {
      throw new Error(`Échec du téléchargement: ${response.statusText}`);
    }

    const buffer = await response.arrayBuffer();
    let rawText = '';

    // Extraire le texte (PDF uniquement pour cet exemple)
    if (file_url.endsWith('.pdf')) {
      const pdfParser = new PDFParser();
      rawText = await pdfParser.parseBuffer(buffer);
    } else {
      rawText = new TextDecoder().decode(buffer);
    }

    // Nettoyer le texte
    const cleanTextResult = cleanText(rawText);
    if (cleanTextResult.length < 50) {
      throw new Error('Texte extrait trop court pour analyse');
    }

    // Extraire les informations
    const emails = extractEmails(cleanTextResult);

    // Préparer les données pour Supabase
    const candidatData = {
      nom: user_name || 'Inconnu',
      prenom: '',
      email: emails[0] || user_email || null,
      telephone: null,
      raw_text: cleanTextResult.substring(0, 10000),
      offre_id: offer_id,
      user_id: user_id,
      fichier: file_url.split('/').pop(),
      cv_url: file_url,
      status: 'analysé',
      parse_status: 'completed',
      date_extraction: new Date().toISOString()
    };

    // Sauvegarder dans Supabase
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') || '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    );

    const { data, error } = await supabase
      .from('candidats')
      .insert(candidatData)
      .select()
      .single();

    if (error) {
      console.error('Erreur Supabase:', error);
      return new Response(JSON.stringify({
        success: false,
        error: error.message
      }), {
        status: 500,
        headers: corsHeaders
      });
    }

    // Retourner le résultat
    return new Response(JSON.stringify({
      success: true,
      candidat_id: data.id,
      message: 'CV analysé et sauvegardé avec succès'
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('Erreur:', error);
    return new Response(JSON.stringify({
      success: false,
      error: error.message,
      suggestion: 'Vérifiez le format du fichier (PDF recommandé)'
    }), {
      status: 500,
      headers: corsHeaders
    });
  }
});
