import { Skeleton } from "../atoms";
import { EditorSection } from "../editor/editor-section";

/** Agency settings sections pad 24px with no side inset: the tab's column already has it. */
export const settingsSectionClass = "px-0 py-6";

type SkeletonSectionShape = { title: string; fields: string[] };

const AGENCY_SECTIONS: SkeletonSectionShape[] = [
  { title: "General", fields: ["w-140", "w-140"] },
  { title: "Team", fields: ["w-140", "w-80"] },
  { title: "Ownership", fields: ["w-100"] }
];

/** Holds each settings section while the values load: the agency's by default, or the sections given (field widths as classes). */
export function SettingsSkeleton({ sections = AGENCY_SECTIONS }: { sections?: SkeletonSectionShape[] }) {
  return (
    <div aria-busy="true" aria-label="Loading settings" className="flex flex-col">
      {sections.map((section) => <SkeletonSection fields={section.fields} key={section.title} title={section.title} />)}
    </div>
  );
}

function SkeletonSection({ fields, title }: { fields: string[]; title: string }) {
  return (
    <EditorSection className={settingsSectionClass} title={title}>
      <div className="flex flex-col gap-4">
        {fields.map((width, index) => (
          <div className="flex flex-col gap-1.5" key={index}>
            <Skeleton className="h-2.5 w-30" />
            <Skeleton className={`h-8 max-w-full ${width}`} />
          </div>
        ))}
      </div>
    </EditorSection>
  );
}
