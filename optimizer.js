export function optimize(matrix, vehicles) {
  const stops = matrix.slice(1).map((_, i) => i + 1);
  if (!stops.length || vehicles < 1 || vehicles > stops.length || !Number.isInteger(vehicles)) throw Error('Choose one or more deliveries per vehicle.');
  if (matrix.some(row => row.length !== matrix.length || row.some(n => !Number.isFinite(n) || n < 0))) throw Error('Some stops cannot be reached by road. Move those pins.');
  function evaluate(order) {
    let from=0, score=0;
    const routes=[];
    for(let i=0;i<vehicles;i++){
      const end=Math.round((i+1)*order.length/vehicles);
      const route=[0,...order.slice(from,end),0];
      for(let j=1;j<route.length;j++) score+=matrix[route[j-1]][route[j]];
      routes.push(route);from=end;
    }
    return {routes,score};
  }
  const standard=evaluate(stops);
  let best=standard;
  const trail=matrix.map(row=>row.map(()=>1));
  for(let iteration=0;iteration<60;iteration++){
    const solutions=[];
    for(let ant=0;ant<24;ant++){
      const remaining=[...stops], order=[];
      while(remaining.length){
        const at=order.at(-1)??0;
        const weights=remaining.map(n=>trail[at][n]/Math.max(1,matrix[at][n])**1.6);
        let pick=Math.random()*weights.reduce((a,b)=>a+b,0), k=0;
        while(k<remaining.length-1 && pick>=weights[k])pick-=weights[k++];
        order.push(remaining.splice(k,1)[0]);
      }
      const solution=evaluate(order);
      solutions.push(solution);
      if(solution.score<best.score)best=solution;
    }
    for(const row of trail)for(let i=0;i<row.length;i++)row[i]=Math.max(.01,row[i]*.8);
    for(const s of solutions)for(const route of s.routes)for(let j=1;j<route.length;j++)trail[route[j-1]][route[j]]+=standard.score/Math.max(1,s.score)/10;
  }
  return {standard,best};
}
