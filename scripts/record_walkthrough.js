async (page) => {
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // 1. Initial Desktop Viewport
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('http://localhost:3000', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#orbit-task-prompt', { timeout: 8000 });
  await pause(1000);

  // 2. Attach context via @Context mention picker
  const contextBtn = page.locator('button[aria-label="Mention workspace context"]').first();
  if (await contextBtn.isVisible()) {
    await contextBtn.click();
    await pause(600);
    const firstOption = page.locator('div[role="listbox"] button').first();
    if (await firstOption.isVisible()) {
      await firstOption.click();
      await pause(500);
    }
  }

  // 3. Type task prompt
  await page.fill(
    '#orbit-task-prompt',
    'Synthesize competitor landscape and highlight AI agent differentiation'
  );
  await pause(800);

  // 4. Run Task & showcase streaming response
  await page.locator('button:has-text("Run task")').first().click();
  await pause(1200);

  // 5. Mid-run steer
  const steerInput = page.locator('#orbit-task-prompt');
  if (await steerInput.isVisible()) {
    await steerInput.fill('Include actionable recommendations for enterprise buyers');
    await pause(600);
    const steerBtn = page.locator('button:has-text("Steer agent")').first();
    if (await steerBtn.isVisible()) {
      await steerBtn.click();
      await pause(1200);
    }
  }

  // 6. Switch Right Pane to Computer view & toggle direct Takeover
  const computerTab = page.locator('button[role="tab"]:has-text("Computer")').first();
  if (await computerTab.isVisible()) {
    await computerTab.click();
    await pause(1000);
    const takeoverBtn = page.locator('button:has-text("Take over")').first();
    if (await takeoverBtn.isVisible()) {
      await takeoverBtn.click();
      await pause(1000);
      await takeoverBtn.click(); // Toggle back
      await pause(500);
    }
  }

  // 7. Switch to Artifact Canvas pane
  const canvasTab = page.locator('button:has-text("Canvas")').first();
  if (await canvasTab.isVisible()) {
    await canvasTab.click();
    await pause(1200);
    // Scroll through the artifact
    await page.mouse.wheel(0, 300);
    await pause(600);
    await page.mouse.wheel(0, -300);
    await pause(500);
  }

  // 8. Human-in-the-loop action approval
  const approveBtn = page.locator('button:has-text("Approve & continue")').first();
  if (await approveBtn.isVisible()) {
    await approveBtn.click();
    await pause(900);
  }

  // 9. Automations View Walkthrough
  await page.locator('button:has-text("Automations")').first().click();
  await page.waitForSelector('h1:has-text("Automations")', { timeout: 5000 });
  await pause(1000);
  const runNowBtn = page.locator('button:has-text("Run now")').first();
  if (await runNowBtn.isVisible()) {
    await runNowBtn.click();
    await pause(800);
  }
  const testRuleBtn = page.locator('button:has-text("Test rule")').first();
  if (await testRuleBtn.isVisible()) {
    await testRuleBtn.click();
    await pause(800);
  }

  // 10. Library View Walkthrough
  await page.locator('button:has-text("Library")').first().click();
  await page.waitForSelector('h1:has-text("Library")', { timeout: 5000 });
  await pause(800);
  const searchInput = page.locator('input[aria-label="Search files by name or type"]');
  await searchInput.fill('Analysis');
  await pause(700);
  await searchInput.fill('');
  await pause(500);
  const listViewBtn = page.locator('button[aria-label="List view"]');
  await listViewBtn.click();
  await pause(700);
  const gridViewBtn = page.locator('button[aria-label="Grid view"]');
  await gridViewBtn.click();
  await pause(600);
  const refreshLibBtn = page.locator('button[aria-label="Refresh library"]');
  if (await refreshLibBtn.isVisible()) {
    await refreshLibBtn.click();
    await pause(1000);
  }

  // 11. Integrations View Walkthrough
  await page.locator('button:has-text("Integrations")').first().click();
  await page.waitForSelector('h1:has-text("Integrations")', { timeout: 5000 });
  await pause(1000);
  const manageBtn = page.locator('button:has-text("Manage")').first();
  if (await manageBtn.isVisible()) {
    await manageBtn.click();
    await pause(1200);
    const closeManage = page.locator('button[aria-label="Close integration settings"]');
    if (await closeManage.isVisible()) {
      await closeManage.click();
    } else {
      await page.keyboard.press('Escape');
    }
    await pause(600);
  }

  // 12. Settings & Dark Mode Walkthrough
  await page.locator('button:has-text("Settings")').first().click();
  await page.waitForSelector('h1:has-text("Settings")', { timeout: 5000 });
  await pause(800);
  await page.locator('button:has-text("Preferences")').first().click();
  await pause(600);
  const darkToggle = page.locator('button:has-text("Dark")').first();
  if (await darkToggle.isVisible()) {
    await darkToggle.click();
    await pause(1200);
  }

  // 13. Command Palette in Dark Mode
  const cmdKBtn = page.locator('button[aria-label="Open command palette"]').first();
  if (await cmdKBtn.isVisible()) {
    await cmdKBtn.click();
    await pause(1000);
    await page.keyboard.press('Escape');
    await pause(600);
  }

  // 14. Responsive Mobile Drawer Walkthrough
  await page.setViewportSize({ width: 390, height: 844 });
  await pause(800);
  const mobileMenuBtn = page.locator('button[aria-label="Open navigation menu"]').first();
  if (await mobileMenuBtn.isVisible()) {
    await mobileMenuBtn.click();
    await pause(900);
    await page.locator('button:has-text("Tasks"):visible').first().click();
    await pause(1000);
  }

  // Mobile Pane switching between Chat, Trace, Computer, and Canvas
  const mobileTraceTab = page.locator('div[aria-label="Mobile workspace view"] button:has-text("Trace")').first();
  if (await mobileTraceTab.isVisible()) {
    await mobileTraceTab.click();
    await pause(800);
  }
  const mobileComputerTab = page.locator('div[aria-label="Mobile workspace view"] button:has-text("Computer")').first();
  if (await mobileComputerTab.isVisible()) {
    await mobileComputerTab.click();
    await pause(800);
  }
  const mobileChatTab = page.locator('div[aria-label="Mobile workspace view"] button:has-text("Chat")').first();
  if (await mobileChatTab.isVisible()) {
    await mobileChatTab.click();
    await pause(800);
  }

  // 15. Return to Desktop & Clean Finish
  await page.setViewportSize({ width: 1440, height: 900 });
  await pause(1000);
}
