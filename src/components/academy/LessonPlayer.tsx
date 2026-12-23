import { FileText } from 'lucide-react';
import type { AcademyLesson } from '@/lib/academy';
import { hasPlayableVideo } from '@/lib/academyProgress';

export function LessonPlayer({ lesson }: { lesson: AcademyLesson }) {
  if (!hasPlayableVideo(lesson.videoUrl)) {
    return (
      <div className="flex items-start gap-3 rounded-surface border border-border bg-bg-tertiary p-6">
        <FileText aria-hidden="true" className="icon-lg shrink-0 text-accent-graphic" />
        <div>
          <p className="font-nav text-base font-bold text-text-primary">The video for this lesson is not published yet</p>
          <p className="mt-1 text-sm text-text-secondary">The written steps below cover the same task.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="aspect-video w-full overflow-hidden rounded-surface border border-border bg-surface-inverse">
      <iframe
        key={lesson.id}
        src={lesson.videoUrl}
        title={`Video lesson: ${lesson.title}`}
        className="h-full w-full"
        referrerPolicy="strict-origin-when-cross-origin"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
      />
    </div>
  );
}
