import json
from pathlib import Path
root=Path(__file__).resolve().parents[2]
inv=json.loads((root/'docs/design-system/cms-inventory.json').read_text())
state=json.loads((root/'docs/design-system/figma-state.json').read_text())
exports={name: row['path'] for row in inv['sourceModuleInventory'] for name in row['exports']}
aliases={'IconButton/Bare':'BareIconButton','IconButton/Raised':'IconButton','Switch':'Toggle','Search':'SearchInput','Field':'FormField','Status':'StatusBadge','Tag':'TagInput','Tab':'WorkspaceTabs','ReferenceRow':'MultiReferenceControl','RepeatedObjects':'StructuredControl','ObjectCard':'StructuredControl','VideoCard':'VideoControl','FileCard':'FileControl','Relations':'RecordRelations','SidebarItem':'CollectionSidebar','RecordsToolbar':'Root','RecordListHeader':'RecordListPane','RecordListRow':'RecordListPane','TableHeader':'RecordTable','TableRow':'RecordTable','ItemDetails':'Details','EditorHeader':'Header','EditorFooter':'Footer','SegmentedSwitch':'LinkControl','SlugField':'FieldControl','SiteSettingsSidebar':'SiteSettingsView','PageSettingsSidebar':'PageList','MenuItem':'Menu','ContextMenu':'Menu','Notice':'Alerts','Toast':'ToastProvider','EmptyState':'RecordTable','LoadingState':'Loading'}
design_only = {
    'Doc/CodeSync/Synced',
    'Doc/CodeSync/Design ahead',
    'Doc/CodeSync/Code ahead',
    'Doc/CodeSync/Not in code',
    'Doc/CodeExample',
}
retired_components = {'RecordEditor/MoreActions'}
rows=[]
retired_paths=0
for key,node in state['components'].items():
    if key in design_only or key in retired_components:
        continue
    code=aliases.get(key,aliases.get(key.split('/')[0],key.split('/')[0]));note=''
    if key.startswith('Icon/'):
        code=key.split('/')[1];source='lucide-react';note='Dependency SVG geometry.'
        if code=='Brand':code='Logo';source=exports[code];note='Exact supplied SVG mark.'
    elif key=='Brand/Wordmark':code='Wordmark';source='https://github.com/Three-Acts/three-acts-web/blob/main/src/components/brand/wordmark.astro';note='Exact supplied SVG wordmark.'
    else:
        source=exports.get(code)
        if key=='SettingsHeader':source='src/components/editor/settings-header.tsx'
        if key=='RecordEditor/Root':source='src/components/editor/record-editor.tsx';code='RecordEditor.Root'
        if key=='RecordsToolbar':source='src/components/workspace/toolbar.tsx';code='Toolbar.Root'
        if key in ['EditorHeader','EditorFooter']:source='src/components/editor/record-editor-layout.tsx';code='EditorLayout.'+('Header' if key=='EditorHeader' else 'Footer')
        if code=='Menu':source='@base-ui/react/menu';note='Composed menu anatomy, not a separate application export.'
        if key.split('/')[0] in ['ObjectCard','RepeatedObjects','ReferenceRow','TableHeader','TableRow','SidebarItem','RecordListHeader','RecordListRow','ItemDetails','SiteSettingsSidebar']:note='Internal anatomy/composition of the named source component.'
    if not source:raise RuntimeError(f'No source for {key} / {code}')
    if source.startswith('src/') and not (root/source).is_file():
        raise RuntimeError(source)
    if source.startswith('apps/cms/'):
        retired_paths += 1
        note = ' '.join(filter(None, [note, 'Historical path in the pre-extraction CMS.']))
    rows.append({'figmaName':key,'nodeId':node,'componentName':code,'source':source,'note':note})
(root/'docs/design-system/component-source-map.json').write_text(json.dumps({'status':'Current source paths verified. Historical paths are labeled. Native Code Connect unavailable on this Figma plan.','mappings':rows},indent=2)+'\n')
print(f'{len(rows)} source mappings ({retired_paths} historical), {len(design_only)} design-only and {len(retired_components)} retired component omitted')
