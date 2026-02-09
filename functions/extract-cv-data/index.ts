// functions/extract-cv-data/index.ts
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { PDFParser } from "https://esm.sh/pdf-parse";
import { extract } from "https://esm.sh/@extractus/article-extractor";

// Configuration CORS
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

// Fonction pour nettoyer le texte
function cleanText(text: string): string {
  return text
    .replace(/\s+/g, ' ') // Remplacer les espaces multiples
    .replace(/[^\w\sàâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ-]/g, '') // Garder les caractères français
    .trim();
}

// Fonction pour extraire les emails
function extractEmails(text: string): string[] {
  const emailRegex = /([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\.[a-zA-Z0-9_-]+)/gi;
  return [...text.matchAll(emailRegex)].map(match => match[1]);
}

// Fonction pour extraire les téléphones
function extractPhones(text: string): string[] {
  const phoneRegex = /(?:\+33|0)[1-9](?:[\s.-]?\d{2}){4}/g;
  return [...text.matchAll(phoneRegex)].map(match => match[0]);
}

// Fonction pour extraire les compétences
function extractSkills(text: string): string[] {
  const skillKeywords = [
    'javascript', 'python', 'java', 'c++', 'php', 'react', 'angular', 'vue', 'node',
    'sql', 'nosql', 'mongodb', 'postgresql', 'aws', 'azure', 'docker', 'kubernetes',
    'git', 'linux', 'windows', 'agile', 'scrum', 'devops', 'machine learning'
  ];

  return skillKeywords
    .filter(skill => new RegExp(`\\b${skill}\\b`, 'i').test(text))
    .map(skill => skill.toLowerCase());
}

// Fonction pour extraire les expériences
function extractExperiences(text: string): { company: string; position: string; years: string }[] {
  const experienceRegex = /(?:\b(?:expérience|chez|à|au|en)\b[\s\S]{0,50}?\b(?:[A-Z][a-z]+(?:\s[A-Z][a-z]+)*)\b[\s\S]{0,30}?(?:en\s*\d{4}|de\s*\d{4}|à\s*\d{4}|\d{4}\s*-\s*\d{4}|\d{4}\s*à\s*présent))/gi;
  const matches = [...text.matchAll(experienceRegex)];

  return matches.map(match => {
    const matchText = match[0];
    const companyMatch = matchText.match(/(?:chez|à|au|en)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)*)/i);
    const positionMatch = matchText.match(/(?:en\s*qualité\s*de|comme|poste\s*de)\s+([a-z\s]+)/i);
    const yearsMatch = matchText.match(/(?:\d{4}\s*-\s*\d{4}|\d{4}\s*à\s*présent|de\s*\d{4}\s*à\s*\d{4})/);

    return {
      company: companyMatch ? companyMatch[1] : 'Non spécifié',
      position: positionMatch ? positionMatch[1] : 'Non spécifié',
      years: yearsMatch ? yearsMatch[0] : 'Non spécifié'
    };
  });
}

// Fonction pour extraire les formations
function extractFormations(text: string): { school: string; degree: string; years: string }[] {
  const formationRegex = /(?:\b(?:diplôme|formation|études|licence|master|bac\s*\+?\d+|ingénieur|doctorat)\b[\s\S]{0,50}?\b(?:[A-Z][a-z]+(?:\s[A-Z][a-z]+)*)\b[\s\S]{0,30}?(?:en\s*\d{4}|obtenu\s*en\s*\d{4}|\d{4}\s*-\s*\d{4}))/gi;
  const matches = [...text.matchAll(formationRegex)];

  return matches.map(match => {
    const matchText = match[0];
    const schoolMatch = matchText.match(/(?:à\s+l['\']?|à\s+|de\s+|diplôme\s+de\s+)(?:l['\']?\s*)?([A-Z][a-z]+(?:\s[A-Z][a-z]+)*)/i);
    const degreeMatch = matchText.match(/(?:diplôme\s*de|formation\s*en|licence|master|bac\s*\+?\d+|ingénieur|doctorat)/i);
    const yearsMatch = matchText.match(/(?:en\s*\d{4}|obtenu\s*en\s*\d{4}|\d{4}\s*-\s*\d{4})/);

    return {
      school: schoolMatch ? schoolMatch[1] : 'Non spécifié',
      degree: degreeMatch ? degreeMatch[0] : 'Non spécifié',
      years: yearsMatch ? yearsMatch[0] : 'Non spécifié'
    };
  });
}

// Fonction principale
serve(async (req) => {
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
    const { file_url, offer_id, user_id, user_name, user_email, message } = await req.json();

    if (!file_url) {
      return new Response(JSON.stringify({ error: 'URL du fichier manquante' }), {
        status: 400,
        headers: corsHeaders
      });
    }

    // 1. Télécharger le fichier
    const response = await fetch(file_url);
    if (!response.ok) {
      throw new Error(`Échec du téléchargement: ${response.statusText}`);
    }

    const fileType = response.headers.get('content-type') || '';
    const buffer = await response.arrayBuffer();
    let rawText = '';

    // 2. Extraire le texte selon le type de fichier
    if (fileType.includes('pdf')) {
      const pdfParser = new PDFParser();
      rawText = await pdfParser.parseBuffer(buffer);
    }
    else if (fileType.includes('msword') || fileType.includes('openxmlformats-officedocument')) {
      // Pour les fichiers Word, utiliser une bibliothèque comme mammoth.js
      // (nécessite une implémentation spécifique pour Deno)
      rawText = "Extraction de texte pour Word non implémentée (utilisez PDF ou image)";
    }
    else if (fileType.startsWith('image/')) {
      // Pour les images, utiliser Tesseract.js (nécessite une implémentation côté client ou un service externe)
      rawText = "Extraction de texte pour les images non implémentée (utilisez PDF)";
    }
    else {
      rawText = new TextDecoder().decode(buffer);
    }

    // 3. Nettoyer le texte
    const cleanText = cleanText(rawText);
    if (cleanText.length < 50) {
      throw new Error('Texte extrait trop court pour analyse');
    }

    // 4. Extraire les informations
    const emails = extractEmails(cleanText);
    const phones = extractPhones(cleanText);
    const skills = extractSkills(cleanText);
    const experiences = extractExperiences(cleanText);
    const formations = extractFormations(cleanText);

    // 5. Déterminer le nom et prénom depuis le texte
    let nom = user_name || 'Inconnu';
    let prenom = '';

    // Recherche de "Nom: " ou "Prénom: " dans le texte
    const nomMatch = cleanText.match(/nom[: ]+([A-Z][a-z]+)/i);
    const prenomMatch = cleanText.match(/prénom[: ]+([A-Z][a-z]+)/i);

    if (nomMatch) nom = nomMatch[1];
    if (prenomMatch) prenom = prenomMatch[1];

    // 6. Préparer les données pour Supabase
    const candidatData = {
      nom: nom,
      prenom: prenom,
      email: emails[0] || user_email || null,
      telephone: phones[0] || null,
      competences: skills,
      experiences: experiences,
      formations: formations,
      raw_text: cleanText.substring(0, 10000), // Limiter à 10k caractères
      offre_id: offer_id,
      user_id: user_id,
      user_name: user_name,
      user_email: user_email,
      message_candidature: message || null,
      fichier: file_url.split('/').pop(),
      cv_url: file_url,
      status: 'analysé',
      parse_status: 'completed',
      date_extraction: new Date().toISOString()
    };

    // 7. Sauvegarder dans Supabase
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL'),
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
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
        error: error.message,
        details: candidatData
      }), {
        status: 500,
        headers: corsHeaders
      });
    }

    // 8. Retourner le résultat
    return new Response(JSON.stringify({
      success: true,
      candidat_id: data.id,
      candidat: {
        nom: data.nom,
        prenom: data.prenom,
        email: data.email,
        telephone: data.telephone,
        competences: data.competences,
        experiences: data.experiences,
        formations: data.formations
      },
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

