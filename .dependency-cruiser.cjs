/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'G4-http-no-prisma-or-repositories',
      comment: 'Nada em api/src/http/ importa @prisma/client nem api/src/repositories/',
      severity: 'error',
      from: { path: '^api/src/http/' },
      to: {
        path: '(^api/src/repositories/|node_modules/@prisma/client(/|$)|^@prisma/client(/|$))',
      },
    },
    {
      name: 'G6-services-no-http-express-multer',
      comment: 'Nada em api/src/services/ importa express, multer ou api/src/http/ (incl. import type)',
      severity: 'error',
      from: { path: '^api/src/services/' },
      to: {
        path: '(^api/src/http/|node_modules/(@types/)?(express|express-serve-static-core|multer)(/|$)|^(express|express-serve-static-core|multer)(/|$))',
      },
    },
    {
      name: 'G7-openai-only-in-integrations',
      comment: 'O pacote openai só pode ser importado em api/src/integrations/',
      severity: 'error',
      from: { path: '^api/src/', pathNot: '^api/src/integrations/' },
      to: {
        path: '(node_modules/openai(/|$)|^openai(/|$))',
      },
    },
    {
      name: 'G8-web-no-api-imports',
      comment: 'Nada em web/ importa arquivos de api/ (incl. import type)',
      severity: 'error',
      from: { path: '^web/' },
      to: { path: '^api/' },
    },
    {
      name: 'G9-no-circular',
      comment: 'Nenhum import circular em api/src/ nem em web/src/',
      severity: 'error',
      from: { path: '^(api/src|web/src)/' },
      to: { circular: true },
    },
    {
      name: 'G11-prisma-only-in-repositories',
      comment: 'Regra própria: @prisma/client só pode ser importado em api/src/repositories/',
      severity: 'error',
      from: { path: '^api/src/', pathNot: '^api/src/(repositories|http)/' },
      to: {
        path: '(node_modules/@prisma/client(/|$)|^@prisma/client(/|$))',
      },
    },
  ],
  options: {
    tsPreCompilationDeps: true,
    doNotFollow: {
      path: 'node_modules',
    },
    enhancedResolveOptions: {
      extensions: ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.json', '.d.ts'],
    },
  },
}
