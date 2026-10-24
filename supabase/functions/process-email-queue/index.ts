Deno.serve(async () => {
  return new Response(
    JSON.stringify({ disabled: true, message: "Email queue processing is disabled" }),
    { status: 200, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } }
  );
});
