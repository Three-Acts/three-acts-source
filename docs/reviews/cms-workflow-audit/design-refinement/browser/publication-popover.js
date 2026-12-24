async (page) => {
  const publicationRequests=[];
  const errors=[];
  const capture=message=>{if(message.type()==='error')errors.push(message.text());};
  page.on('console',capture);
  await page.route(/\/api\/(?:cms\/publish|deploy)(?:\?|$)/,async route=>{publicationRequests.push(route.request().url());await route.abort();});
  const publish=page.getByRole('button',{name:'Publish site',exact:true});
  const sizes=[];
  for(const [width,height] of [[1440,900],[1920,1080],[720,900],[390,844]]){
    await page.setViewportSize({width,height});
    if(await publish.innerText()!=='Publish')throw new Error('Trigger includes content other than compact label');
    const trigger=await publish.boundingBox();
    await publish.click({position:{x:10,y:trigger.height/2}});
    const dialog=page.getByRole('dialog',{name:'Publish site',exact:true});
    await dialog.waitFor();
    await dialog.getByRole('button',{name:/^(Publish \d+ items?|Rebuild site)$/}).waitFor();
    await dialog.evaluate(async el=>{await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);await Promise.allSettled(el.getAnimations().map(animation=>animation.finished));});
    const info=await dialog.evaluate(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right,top:el.getBoundingClientRect().top,bottom:el.getBoundingClientRect().bottom,popupHeight:el.getBoundingClientRect().height,headerHeight:document.querySelector('header')?.getBoundingClientRect().height,bodyHeight:el.children[1].getBoundingClientRect().height,viewportHeight:el.children[1].children[0].clientHeight,scrollHeight:el.children[1].children[0].scrollHeight,footerTop:el.children[2].getBoundingClientRect().top,viewportBottom:el.children[1].children[0].getBoundingClientRect().bottom}));
    if(info.left<0||info.right>width||info.top<0||info.bottom>height||info.viewportBottom>info.footerTop+1)throw new Error(JSON.stringify({width,...info}));
    if(width>=720&&info.headerHeight!==40)throw new Error(`Header height ${info.headerHeight} at${width}`);
    await dialog.getByRole('region',{name:'Publish destination',exact:true}).getByText('Current site',{exact:true}).waitFor();
    await page.screenshot({path:`output/playwright/cms-workflow-audit/design-refinement/publish-${width}.png`});
    const lastItem=dialog.getByRole('region',{name:'Queued publication changes',exact:true}).getByRole('listitem').last();
    if(await lastItem.count()){await lastItem.scrollIntoViewIfNeeded();if(!await lastItem.isVisible())throw new Error('Last queued item unreachable');}
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Publish site');
    // Clicking the chevron inside the same button opens the same review panel.
    await publish.locator('svg').last().click();
    await dialog.waitFor();
    await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
    await dialog.waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Publish site');
    // Outside dismissal must also close without invoking either write action.
    await publish.click();
    await dialog.waitFor();
    await page.getByRole('navigation',{name:'Workspace',exact:true}).click({position:{x:2,y:2}});
    await dialog.waitFor({state:'hidden'});
    sizes.push({viewport:{width,height},triggerHeight:trigger.height,...info});
  }
  page.off('console',capture);
  if(publicationRequests.length)throw new Error(`Trigger submitted publication: ${JSON.stringify(publicationRequests)}`);
  if(errors.length)throw new Error(errors.join('; '));
  await page.setViewportSize({width:1440,height:900});
  return {result:'PASS',sizes,labelAndChevronOpen:true,escapeAndCancelRestoreFocus:true,outsideDismisses:true,lastQueuedItemReachable:true,publicationRequests,applicationConsoleErrors:errors,limitation:'No publication or deployment confirmation was activated.'};
}
