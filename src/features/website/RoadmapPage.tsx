import React from 'react';
import { RoadmapPortal, type RoadmapPortalTab } from '../roadmap/RoadmapPortal';

interface RoadmapPageProps {
  initialTab?: RoadmapPortalTab;
  initialItemSlug?: string;
  isAuthenticated: boolean;
  userRole?: string;
  userDisplayName?: string;
  onNavigate?: (path: string) => void;
}

export const RoadmapPage: React.FC<RoadmapPageProps> = ({
  initialTab = 'board',
  initialItemSlug,
  isAuthenticated,
  userRole,
  userDisplayName,
  onNavigate,
}) => {
  return (
    <RoadmapPortal
      initialTab={initialTab}
      initialItemSlug={initialItemSlug}
      isAuthenticated={isAuthenticated}
      userRole={userRole}
      userDisplayName={userDisplayName}
      onNavigate={onNavigate}
    />
  );
};
