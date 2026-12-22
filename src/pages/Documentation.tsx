import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  BookOpen,
  Cpu,
  Palette,
  ShieldCheck,
  TriangleAlert,
  Music2,
} from "lucide-react";
import { Badge, Button, Card, PageHeader } from "../components/ui";

const SECTIONS = [
  {
    icon: <ShieldCheck className="h-4 w-4" />,
    title: "Installation & sécurité",
    body: [
      "COSA NOSTRA remplace app.asar par un petit stub qui charge cosa-nostra.asar.",
      "L'archive Discord d'origine est conservée dans _app.asar, et une copie de sauvegarde SHA-256 est gardée dans le dossier de données COSA NOSTRA.",
      "La désinstallation restaure l'archive d'origine et vérifie son hash. Après une mise à jour de Discord, la nouvelle archive est restaurée au lieu de l'ancienne.",
      "Rien n'est modifié sans consentement explicite dans la boîte de dialogue d'installation.",
    ],
  },
  {
    icon: <Cpu className="h-4 w-4" />,
    title: "Electron vs Phoenix / Rust",
    body: [
      "Electron : Discord utilise app.asar et un moteur Chromium. C'est le cas supporté par l'installation COSA NOSTRA (intégration expérimentale, non validée sur un client réel).",
      "Phoenix / Rust / GPUI : architecture différente, détectée par COSA NOSTRA à partir de marqueurs réels (absence d'ASAR, fichiers ou chaînes Phoenix/GPUI).",
      "Aucune interface d'extension Phoenix publique vérifiée n'est connue de cette version : COSA NOSTRA ne patche jamais un client Phoenix avec le loader Electron. Les fonctions compagnon restent disponibles.",
      "Stable, PTB et Canary sont des canaux de distribution, pas des architectures : chacun peut être Electron ou Phoenix.",
    ],
  },
  {
    icon: <Palette className="h-4 w-4" />,
    title: "Thèmes, plugins et panneau dans Discord",
    body: [
      "Une fois le fork installé et Discord redémarré, le panneau COSA NOSTRA apparaît dans les réglages Discord, avec les plugins Vencord.",
      "Les thèmes CSS et les réglages de plugins sont gérés depuis ce panneau.",
      "Les presets COSA NOSTRA sont créés dans le dossier de thèmes au premier démarrage du fork.",
      "Le panneau de session flottant (bouton CN) permet d'activer/désactiver le thème et de recharger l'interface.",
    ],
  },
  {
    icon: <Palette className="h-4 w-4" />,
    title: "Splash personnalisé",
    body: [
      "Configurable via %APPDATA%\\Vencord\\cosa-splash.json (créé automatiquement).",
      "Champs : enabled, logo, title, messages, accent, background, duration, showProgress.",
      "logo accepte une URL, un chemin local, ou une valeur vide pour le logo COSA NOSTRA embarqué.",
      "Pour revenir au splash Discord d'origine : enabled = false.",
    ],
  },
  {
    icon: <Music2 className="h-4 w-4" />,
    title: "Cosafy",
    body: [
      "Le widget est livré dans cosafy/ (HTML, CSS, JS) avec un cadre « pris dans les cordes ».",
      "La seule source de données est Cosafy.setSource(source) : getCurrentTrack, play, pause, next, previous, subscribe optionnel.",
      "Aucun service Spotify n'existe dans ce dépôt : sans source branchée, le widget affiche un état vide, jamais une fausse musique.",
    ],
  },
  {
    icon: <TriangleAlert className="h-4 w-4" />,
    title: "Limites connues",
    body: [
      "L'intégration Discord est expérimentale et n'a pas été validée sur un vrai client.",
      "Le panneau Discord peut être cassé par une mise à jour majeure de Discord ; le splash et le patcher sont conçus pour échouer proprement.",
      "La marketplace nécessite une vraie URL HTTPS ; le catalogue fourni est du contenu d'exemple non installable.",
      "La vérification de signature des mises à jour n'est pas implémentée : seul le SHA-256 est vérifié, et aucun installateur n'est exécuté automatiquement.",
    ],
  },
];

export function DocumentationPage() {
  const navigate = useNavigate();

  return (
    <div className="h-screen overflow-y-auto">
      <header className="sticky top-0 z-20 border-b border-edge/70 bg-bg/85 backdrop-blur">
        <div className="mx-auto flex w-full max-w-4xl items-center gap-3 px-6 py-4">
          <img src="/brand/logo.png" alt="COSA NOSTRA" className="h-9 w-9 rounded-xl border border-brand/30 object-cover" />
          <div>
            <p className="font-display text-sm font-bold tracking-[0.16em] text-ink">COSA NOSTRA</p>
            <p className="text-[10px] uppercase tracking-[0.14em] text-muted">Documentation Discord</p>
          </div>
          <Button size="sm" variant="secondary" className="ml-auto" onClick={() => navigate("/")}>
            <ArrowLeft className="h-3.5 w-3.5" /> Installation
          </Button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl space-y-4 px-6 py-7">
        <PageHeader
          title="Documentation"
          subtitle="Comment fonctionne l'intégration Discord de COSA NOSTRA, ce qui est supporté et ce qui ne l'est pas."
        />

        <div className="flex items-start gap-2 rounded-xl border border-edge bg-surface/50 px-3.5 py-2.5 text-[11px] leading-relaxed text-muted">
          <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-light" />
          COSA NOSTRA est sous licence GPL-3.0 et inclut un fork de Vencord. Ce document décrit le comportement réel de cette
          version, sans promesse d'intégration non testée.
        </div>

        {SECTIONS.map((section) => (
          <Card key={section.title} className="space-y-3">
            <div className="flex items-center gap-2 text-brand-light">
              {section.icon}
              <h3 className="font-medium text-ink">{section.title}</h3>
            </div>
            <ul className="space-y-1.5 text-xs leading-relaxed text-muted">
              {section.body.map((line) => (
                <li key={line} className="flex gap-2">
                  <span className="mt-[3px] h-1 w-1 shrink-0 rounded-full bg-brand-light/70" />
                  {line}
                </li>
              ))}
            </ul>
          </Card>
        ))}

        <Card className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-ink">Communauté COSA NOSTRA</p>
            <p className="text-xs text-muted">Aide, thèmes et annonces : discord.gg/cnst</p>
          </div>
          <Badge tone="brand">GPL-3.0</Badge>
        </Card>
      </main>
    </div>
  );
}
