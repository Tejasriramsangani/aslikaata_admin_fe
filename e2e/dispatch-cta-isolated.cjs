// Standalone browser regression: intercept every API; never contact a business backend.
const { chromium } = require('@playwright/test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const output = process.env.DISPATCH_QA_OUTPUT;
if (!output) throw new Error('Explicit DISPATCH_QA_OUTPUT required');
const date = '2026-11-25', pickupId = '640000000000000000000001', employeeId = '640000000000000000000002', slotId = '640000000000000000000003';
const code = 'AK-GU6QZ53J';
const jwt = 'test.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now()/1000)+3600 })).toString('base64url') + '.test';
const ok = data => ({ success: true, data });
async function main() {
  const browser = await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-sandbox','--disable-gpu']});
  const results=[];
  try {
    for (const scenario of ['valid-and-repeat-selection','permission-disabled','permission-error','missing-employee','missing-vehicle','unavailable-slot','capacity-exceeded','backend-failure-recovery','duplicate-clicks']) {
      const context=await browser.newContext({viewport:{width:1440,height:1100}});let posts=0, assigned=false, failed=false;const errors=[];
      await context.addInitScript(token=>{localStorage.setItem('aslikaata_admin_access_token',token);localStorage.setItem('aslikaata_admin_profile',JSON.stringify({userId:'test-admin',role:'SUPER_ADMIN',name:'QA Admin',email:'qa@example.test'}));},jwt);
      if(context.routeWebSocket)await context.routeWebSocket('**/*',ws=>ws.close());
      await context.route('**/*',async route=>{
        const request=route.request(),u=new URL(request.url()),p=u.pathname;
        const reply=async(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
        if(p.startsWith('/api/v1/')) {
          const endpoint=p.slice(7);
          if(endpoint==='/auth/me')return reply(ok({userId:'test-admin',staffRole:'SUPER_ADMIN',roles:['ADMIN']}));
          if(endpoint==='/admin/dispatch/capabilities')return scenario==='permission-error'?reply({success:false,error:'Capability service unavailable'},503):reply(ok({assignment:scenario!=='permission-disabled',reassignment:false,unassignment:false}));
          if(endpoint==='/admin/dispatch/daily-summary')return reply(ok({date,totalScheduled:1,unassigned:assigned?0:1,assigned:assigned?1:0,availableEmployees:1,onDutyEmployees:1,dailyLimit:3}));
          if(endpoint==='/admin/dispatch/workload')return reply(ok({date,dailyLimit:3,items:[]}));
          if(endpoint==='/admin/dispatch/fleet')return reply(ok({date,vehicles:[]}));
          if(endpoint==='/admin/dispatch/daily-pickups')return reply(ok([{_id:pickupId,pickupCode:code,status:assigned?'ASSIGNED':'SCHEDULED',customerName:'Test Customer',scheduledDate:date,timeSlotId:slotId,timeSlotSnapshot:{displayLabel:'9:00 AM – 11:00 AM'},estimatedWeightSnapshot:{displayLabel:'20–50 kg'},addressSnapshot:{line1:'Isolated test address',city:'Vijayawada',pincode:'520010'},assignment:assigned?{employeeProfileId:employeeId,employeeName:'Vinay Palakonda',vehicleNumber:'AP 07 TJ 1120'}:null,categories:[],preparation:{tools:[],remarks:''}}]));
          if(endpoint==='/admin/employees')return reply(ok([{_id:employeeId,fullName:'Vinay Palakonda',employeeCode:'QA-EMP',isLoggedIn:true,onDuty:true,dailyLimit:3,jobsByDate:{}}]));
          if(endpoint==='/admin/vehicles')return reply(ok(scenario==='missing-vehicle'?[]:[{_id:'vehicle-qa',name:'Test Auto',registrationNumber:'AP 07 TJ 1120',vehicleType:'AUTO',status:'ACTIVE'}]));
          if(endpoint==='/catalog/slots')return reply(ok([{_id:slotId,startTime:'09:00',endTime:'11:00',displayLabel:'9:00 AM – 11:00 AM'}]));
          if(endpoint.endsWith('/availability'))return reply(ok({employee:{id:employeeId,profileStatus:'APPROVED',accountStatus:'ACTIVE',onDuty:true},date,excludedPickupId:u.searchParams.get('excludePickupId'),capacity:{dayLoad:0,dailyLimit:3,remaining:3},slots:[{id:slotId,displayLabel:'9:00 AM – 11:00 AM',isAvailable:!['unavailable-slot','capacity-exceeded'].includes(scenario),reasons:scenario==='capacity-exceeded'?['EMPLOYEE_DAY_CAPACITY_EXCEEDED']:scenario==='unavailable-slot'?['EMPLOYEE_SLOT_FULL']:[],employeeBooked:0,employeeSlotCapacity:2,globalBooked:0,globalCapacity:20}]}));
          if(endpoint===`/admin/pickups/${pickupId}/assign`&&request.method()==='POST'){
            posts++;assert.deepEqual(request.postDataJSON(),{employeeProfileId:employeeId,vehicleType:'AUTO',vehicleNumber:'AP 07 TJ 1120'});
            await new Promise(r=>setTimeout(r,250));
            if(scenario==='backend-failure-recovery'&&!failed){failed=true;return reply({success:false,error:'Assignment conflict: pickup changed. Refresh or retry.'},409);}
            assigned=true;return reply(ok({_id:pickupId,status:'ASSIGNED'}),201);
          }
          return reply(ok(endpoint.includes('exceptions')?{counts:{totalExceptions:0},items:[]}:[]));
        }
        if(u.origin==='http://127.0.0.1:4315')return route.continue();
        return route.abort('blockedbyclient');
      });
      const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(`http://127.0.0.1:4315/dispatch?pickup=${code}`);
      const cta=page.getByRole('button',{name:'Assign to employee',exact:true});await cta.waitFor();
      if(scenario!=='missing-employee')await page.getByRole('button',{name:/Vinay Palakonda/}).first().click();
      const feedback=page.locator('#dispatch-assignment-feedback');
      if(scenario==='permission-disabled'){await feedback.getByText(/backend safety policy/).waitFor();assert.ok(await cta.isDisabled());}
      else if(scenario==='permission-error'){await feedback.getByText(/Could not verify backend assignment permission/).waitFor();assert.ok(await cta.isDisabled());}
      else if(scenario==='missing-employee'){await feedback.getByText(/Select an available employee/).waitFor();assert.ok(await cta.isDisabled());}
      else if(scenario==='missing-vehicle'){await feedback.getByText('Select a vehicle.').waitFor();assert.ok(await cta.isDisabled());}
      else if(['unavailable-slot','capacity-exceeded'].includes(scenario)){await feedback.getByText(/Employee or slot unavailable/).waitFor();assert.ok(await cta.isDisabled());}
      else {
        await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Assign to employee')?.disabled);
        if(scenario==='valid-and-repeat-selection'){await page.getByRole('button',{name:/Vinay Palakonda/}).first().click();assert.equal(await cta.isDisabled(),false);}
        if(scenario==='duplicate-clicks')await cta.evaluate(b=>{b.click();b.click();});else await cta.click();
        if(scenario==='backend-failure-recovery'){
          await feedback.getByText(/Assignment conflict/).waitFor();assert.equal(await cta.isDisabled(),false);
          await page.getByRole('button',{name:'Refresh dispatch checks'}).click();
          await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Assign to employee')?.disabled);await cta.click();
        }
        await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()==='Assign to employee'));
        assert.equal(posts,scenario==='backend-failure-recovery'?2:1);
      }
      if(['permission-disabled','missing-vehicle'].includes(scenario))await page.screenshot({path:require('path').join(output,scenario+'.png'),fullPage:true});
      assert.equal(errors.length,0,errors.join('\n'));results.push({scenario,pass:true,assignmentPosts:posts});await context.close();
    }
    console.log(JSON.stringify({passed:results.length,results}));
  } finally {fs.writeFileSync(require('path').join(output,'browser-results.json'),JSON.stringify(results,null,2));await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1});
