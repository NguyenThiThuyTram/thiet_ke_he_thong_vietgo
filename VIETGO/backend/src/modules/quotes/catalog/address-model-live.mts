import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as pause } from 'node:timers/promises';
const imp = (path: string) => import(pathToFileURL(join(process.cwd(), path)).href);
await imp('node_modules/dotenv/config.js');
const { EnvService } = await imp('src/config/env.service.ts');
const { CarrierQuoteCatalog } = await imp('src/integrations/carriers/quote-catalog.ts');
const { CarrierHttpClient } = await imp('src/integrations/carriers/carrier-http.client.ts');
const { GhnAdapter } = await imp('src/integrations/carriers/ghn/ghn.adapter.ts');
const { GhtkAdapter } = await imp('src/integrations/carriers/ghtk/ghtk.adapter.ts');
if (!process.argv.includes('--run-live')) throw new Error('EXPLICIT_RUN_LIVE_REQUIRED_NO_ORDERS');
const env = new EnvService();
if (env.ghnBaseUrl !== 'https://dev-online-gateway.ghn.vn' || env.ghnShopId !== '246323' || env.ghtkBaseUrl !== 'https://services.giaohangtietkiem.vn') throw new Error('EXPECTED_HYBRID_PROFILE_REQUIRED');
const loader = new CarrierQuoteCatalog(env), catalog = loader.load();
function address(province: string, ward: string, model: string, street: string, district?: string) {
  const matches = catalog.addresses.filter((a: any) => a.provinceName === province && a.wardName === ward && (model === 'new' ? a.ghn && 'wardId' in a.ghn : a.districtName === district && a.ghn && 'districtId' in a.ghn));
  if (matches.length !== 1) throw new Error('AMBIGUOUS_TEST_ADDRESS');
  const a = matches[0];
  return { name: 'UC01 synthetic', phone: '0900000001', address: street, provinceCode: a.provinceCode, wardCode: a.wardCode };
}
const hcmNewA = address('Hồ Chí Minh','Phường Thủ Đức','new','Đường Võ Văn Ngân');
const hcmNewB = address('Hồ Chí Minh','Phường Thủ Đức','new','Đường Đặng Văn Bi');
const hcmOldA = address('Hồ Chí Minh','Phường Linh Chiểu','legacy','Đường Võ Văn Ngân','Thành Phố Thủ Đức');
const hcmOldB = address('Hồ Chí Minh','Phường Linh Chiểu','legacy','Đường Đặng Văn Bi','Thành Phố Thủ Đức');
const cases = [
  { name:'HCM_NEW_STREETS', model:'new', sender:hcmNewA, receiver:hcmNewB },
  { name:'HCM_LEGACY_CITY_STREETS', model:'legacy', sender:hcmOldA, receiver:hcmOldB },
  { name:'HCM_LEGACY_DISTRICT_STREETS', model:'legacy', sender:address('Hồ Chí Minh','Phường Linh Chiểu','legacy','Đường Võ Văn Ngân','Quận Thủ Đức'), receiver:address('Hồ Chí Minh','Phường Linh Chiểu','legacy','Đường Đặng Văn Bi','Quận Thủ Đức') },
  { name:'HCM_NEW_UNIVERSITY', model:'new', sender:address('Hồ Chí Minh','Phường Linh Xuân','new','Đại học Nông Lâm, Khu phố 6'),receiver:hcmNewA },
  { name:'HCM_LEGACY_UNIVERSITY', model:'legacy', sender:address('Hồ Chí Minh','Phường Linh Trung','legacy','Đại học Nông Lâm, Khu phố 6','Thành Phố Thủ Đức'),receiver:hcmOldA },
  { name:'HN_TO_HCM_NEW',model:'new',sender:address('Hà Nội','Phường Hoàn Kiếm','new','12 Lê Lai'),receiver:hcmNewA },
  { name:'HN_TO_HCM_LEGACY',model:'legacy',sender:address('Hà Nội','Phường Tràng Tiền','legacy','12 Lê Lai','Quận Hoàn Kiếm'),receiver:hcmOldA },
  { name:'DN_TO_HCM_NEW',model:'new',sender:address('Đà Nẵng','Phường Hải Châu','new','2 Trần Phú'),receiver:hcmNewA },
  { name:'DN_TO_HCM_LEGACY',model:'legacy',sender:address('Đà Nẵng','Phường Hải Châu','legacy','2 Trần Phú','Quận Hải Châu'),receiver:hcmOldA },
];
const report: any = { checkedAt:new Date().toISOString(),profile:{GHN:'SANDBOX',shopId:'246323',GHTK:'PRODUCTION'},scope:'REAL_EXISTING_ADAPTER_GETRATES_ONLY_NO_AUTH_HTTP_OR_DB_INSERT',deadlineMs:9500,resolverCache:'fresh adapter per case; cold',equivalence:'Same public detail strings compared across candidate administrative selections; no crosswalk or physical-location equivalence asserted',parcel:{weightGrams:500,lengthCm:20,widthCm:15,heightCm:10,declaredValueVnd:'200000',codAmountVnd:'0',payer:'SHOP'},cases:[],ordersCreated:0,sourceModifiedByHarness:false };
const output = join(tmpdir(),'vietgo-address-model-live-results.json');let requests=0;
for (const item of cases) {
  const trace: any[] = [], http = new CarrierHttpClient(env), original = http.requestJson.bind(http);
  http.requestJson = async (url: string, init: any) => {
    const u=new URL(url), path=u.pathname;
    const isGhn=u.origin==='https://dev-online-gateway.ghn.vn';
    if (!(isGhn && init.method==='POST' && ['/shiip/public-api/v2/shipping-order/available-services','/shiip/public-api/v2/shipping-order/fee','/shiip/public-api/v2/shipping-order/leadtime'].includes(path)
      || u.origin==='https://services.giaohangtietkiem.vn' && init.method==='GET' && ['/open/api/v1/address/parse-address','/services/shipment/fee'].includes(path)) || ++requests>60) throw new Error('READ_ONLY_REQUEST_BUDGET');
    const entry:any={carrier:isGhn?'GHN':'GHTK',path},start=performance.now();trace.push(entry);
    try {const r:any=await original(url,init);entry.transport='OK';
      if(path.endsWith('parse-address')) {entry.parsed={success:r.success===true,province:r.data?.province?.name??null,district:r.data?.district?.name??null,ward:r.data?.ward?.name??null,recognizedDetail:typeof r.data?.hamlet?.name==='string'&&!!r.data.hamlet.name.trim(),carrierReturnedTwoTier:r.data?.district?.name===r.data?.ward?.name};}
      if(path.endsWith('/fee'))entry.fee={delivery:isGhn?null:r.fee?.delivery??null,total:isGhn?r.data?.total??null:r.fee?.fee??null};
      if(path.endsWith('available-services'))entry.services={apiCode:r.code??null,count:Array.isArray(r.data)?r.data.length:null};
      return r;
    } catch(e:any){entry.transport=e.kind??'ERROR';entry.httpStatus=e.status??null;throw e;}finally{entry.ms=Math.round(performance.now()-start);}
  };
  const input={sender:item.sender,receiver:item.receiver,parcel:{description:'Quần áo',weightGrams:500,lengthCm:20,widthCm:15,heightCm:10,declaredValueVnd:'200000',items:[]},payer:'SHOP',codAmountVnd:'0'};
  const start=performance.now();
  const pair=await Promise.all([new GhnAdapter(env,http,loader).getRates(input),new GhtkAdapter(env,http,loader).getRates(input)]);
  const outcomes=pair.map((r:any,i:number)=>({carrier:i?'GHTK':'GHN',status:r.status,errorCode:r.errorCode,rates:r.rates.map((v:any)=>({serviceCode:v.serviceCode,total:v.totalFeeVnd,available:v.available}))}));
  report.cases.push({name:item.name,model:item.model,input:{sender:{provinceCode:item.sender.provinceCode,wardCode:item.sender.wardCode},receiver:{provinceCode:item.receiver.provinceCode,wardCode:item.receiver.wardCode}},elapsedMs:Math.round(performance.now()-start),outcomes,trace});
  writeFileSync(output,JSON.stringify({...report,requests},null,2));
  console.log(JSON.stringify({name:item.name,outcomes,elapsedMs:Math.round(performance.now()-start)}));
  await pause(1000);
}
console.log(JSON.stringify({output,cases:report.cases.length,requests,ordersCreated:0}));
