import heroStudioImg from '../../assets/images/hero_autobuffer_studio_1797813916196.jpg';
import featureWorkflowImg from '../../assets/images/feature_video_workflow_1797813916387.jpg';
import aboutCreativeImg from '../../assets/images/about_creative_team_1797813915744.jpg';
import { resolveBackendAssetUrl } from '../../services/studioApi';

export const BUILTIN_WEBSITE_IMAGES: Record<string, string> = {
  'builtin:hero_studio': heroStudioImg,
  'builtin:feature_workflow': featureWorkflowImg,
  'builtin:about_studio': aboutCreativeImg,
};

export const BUILTIN_IMAGE_OPTIONS = [
  { token: 'builtin:hero_studio', label: 'Studio Desk (Twilight Alpine)', preview: heroStudioImg },
  { token: 'builtin:feature_workflow', label: 'Video Editing Workflow', preview: featureWorkflowImg },
  { token: 'builtin:about_studio', label: 'Creative Studio Space', preview: aboutCreativeImg },
];

export function resolveWebsiteMediaUrl(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (BUILTIN_WEBSITE_IMAGES[trimmed]) {
    return BUILTIN_WEBSITE_IMAGES[trimmed];
  }
  if (trimmed.startsWith('/api/')) {
    return resolveBackendAssetUrl(trimmed);
  }
  // Only allow safe protocols
  if (/^https?:\/\//i.test(trimmed) || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return trimmed;
  }
  return '';
}
