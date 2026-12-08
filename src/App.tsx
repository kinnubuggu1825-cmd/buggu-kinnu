import React from 'react';
import { AdminPanelView } from './components/AdminPanelView';
import { AudioStudioView } from './components/AudioStudioView';
import { CharacterStudioView } from './components/CharacterStudioView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ImageStudioView } from './components/ImageStudioView';
import { LibraryView } from './components/LibraryView';
import { SceneStudioView } from './components/SceneStudioView';
import { StoryStudioView } from './components/StoryStudioView';
import { StudioShell } from './components/StudioShell';
import { VideoEditorView } from './components/VideoEditorView';
import { VideoStudioView } from './components/VideoStudioView';
import { StudioProvider, useStudio } from './context/StudioContext';

const ActiveWorkspace: React.FC = () => {
  const { activeTab } = useStudio();

  switch (activeTab) {
    case 'video':
      return <VideoStudioView />;
    case 'scenes':
      return <SceneStudioView />;
    case 'characters':
      return <CharacterStudioView />;
    case 'images':
      return <ImageStudioView />;
    case 'audio':
      return <AudioStudioView />;
    case 'story':
      return <StoryStudioView />;
    case 'editor':
      return <VideoEditorView />;
    case 'library':
      return <LibraryView />;
    case 'admin':
      return <AdminPanelView />;
    default:
      return <VideoStudioView />;
  }
};

export default function App() {
  return (
    <ErrorBoundary>
      <StudioProvider>
        <StudioShell>
          <ActiveWorkspace />
        </StudioShell>
      </StudioProvider>
    </ErrorBoundary>
  );
}
