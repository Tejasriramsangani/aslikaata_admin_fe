const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const loaded={};new Function('exports',ts.transpileModule(fs.readFileSync('src/lib/dispatch-assignment.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(loaded);
const {assignmentDisabledReason:reason,availabilityMatchesPickup:matches}=loaded;
const valid={capability:'allowed',busy:false,pickup:{id:'pickup',status:'SCHEDULED'},employeeId:'employee',employeeEligible:true,vehicleSelected:true,availabilityMatches:true,slot:{isAvailable:true,reasons:[]}};
test('valid selections with allowed capability enable assignment',()=>assert.equal(reason(valid),null));
for(const [name,change,pattern] of [
 ['missing pickup',{pickup:null},/Select a pickup/],
 ['missing employee',{employeeId:null},/Select an available employee/],
 ['missing vehicle',{vehicleSelected:false},/Select a vehicle/],
 ['unavailable employee',{employeeEligible:false},/not eligible, off duty, or already assigned in this time slot/],
 ['capacity exceeded',{slot:{isAvailable:false,reasons:['EMPLOYEE_DAY_CAPACITY_EXCEEDED']}},/employee day capacity exceeded/],
 ['permission disabled',{capability:'restricted'},/backend safety policy/],
 ['permission failed',{capability:'error',capabilityError:'HTTP 503'},/HTTP 503/],
 ['checking permission',{capability:'loading'},/Checking backend assignment/],
 ['availability error',{availabilityError:'Try again'},/Could not verify employee availability/],
 ['stale report',{availabilityMatches:false},/Checking employee availability/],
 ['unknown slot',{slot:undefined},/time slot is missing/],
 ['request pending',{busy:true},/being submitted/],
 ['already assigned',{pickup:{id:'pickup',status:'ASSIGNED',assignment:{employeeProfileId:'employee'}}},/no longer available/]
])test(name,()=>assert.match(reason({...valid,...change}),pattern));
test('availability matches employee, actual pickup date AND excluded pickup ID',()=>{const r={employee:{id:'e'},date:'2026-11-25',excludedPickupId:'a'};assert.ok(matches(r,'e','2026-11-25','a'));assert.equal(matches(r,'e','2026-11-25','b'),false);assert.equal(matches(r,'e','2026-11-26','a'),false);assert.equal(matches(r,'other','2026-11-25','a'),false);});
test('a failed check can recover when fresh inputs arrive',()=>{assert.ok(reason({...valid,capability:'error'}));assert.equal(reason(valid),null)});
