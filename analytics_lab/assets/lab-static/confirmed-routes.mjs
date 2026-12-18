export function confirmedRoutesMarkup(routes,escape,active=null){
  const paths=routes.flatMap((route,index)=>{
    const geometry=route.rota_geojson?.geometry||route.rota_geojson;
    if(geometry?.type!=='LineString'||!Array.isArray(geometry.coordinates))return [];
    const points=geometry.coordinates.map(point=>Array.isArray(point)&&point.length>=2?point.slice(0,2).map(Number):[]);
    if(points.length<2||points.some(([x,y])=>!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>180||Math.abs(y)>90))return [];
    return [{route,index,points}];
  });
  if(!paths.length)return '<p>Não há traçados de rota registrados.</p>';
  const points=paths.flatMap(path=>path.points);
  const bounds=points.reduce(([west,east,south,north],[x,y])=>[Math.min(west,x),Math.max(east,x),Math.min(south,y),Math.max(north,y)],
    [Infinity,-Infinity,Infinity,-Infinity]);
  const [west,east,south,north]=bounds,scale=Math.max((east-west)/530,(north-south)/190,.00001);
  const project=([x,y])=>[(320+(x-(west+east)/2)/scale).toFixed(2),(120-(y-(south+north)/2)/scale).toFixed(2)];
  const markup=paths.map(({route,index,points})=>{
    const coords=points.map(project),[x,y]=coords[0],[endX,endY]=coords.at(-1);
    return '<g opacity="'+(active===null||route.id===active?'1':'.45')+'"><title>'+escape(route.origem+' → '+route.destino)+'</title>'+
      '<polyline points="'+coords.map(point=>point.join(',')).join(' ')+'" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'+
      '<circle cx="'+x+'" cy="'+y+'" r="10" fill="var(--accent)"/><text x="'+x+'" y="'+y+'" dy=".35em" text-anchor="middle" fill="var(--surface)" font-size="11">'+Number(route.ordem||index+1)+'</text>'+
      '<circle cx="'+endX+'" cy="'+endY+'" r="4" fill="var(--accent)"/></g>';
  }).join('');
  return '<svg width="100%" height="240" viewBox="0 0 640 240" role="img" aria-label="Geometria confirmada dos trechos">'+markup+'</svg><small>Traçados registrados no relatório, sem base cartográfica.</small>';
}
