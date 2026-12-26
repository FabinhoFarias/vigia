# Next.js em Docker

A Vercel continua sendo o ambiente oficial do frontend. O `Dockerfile` deste
projeto gera uma imagem de produção equivalente, usando o modo `standalone` do
Next.js, para uma migração futura para AWS ECS/EC2, Kubernetes ou outro
provedor sem reescrever o frontend.

## Teste local

O compose usa a API local em `host.docker.internal:4000` por padrão. Defina os
segredos apenas no shell ou em um arquivo de ambiente fora do Git:

```bash
export API_JWT_SECRET='segredo-local-longo'
export SENHA_DEMO='senha-local'
docker compose -f docker-compose.web.yml up --build
```

Abra `http://localhost:3000`. Para apontar para uma API remota:

```bash
API_BASE_URL=https://api.exemplo.com.br \
docker compose -f docker-compose.web.yml up --build
```

## Notas de implantação

- Não é necessário alterar o deploy na Vercel.
- Variáveis secretas não são copiadas para a imagem e não devem ser colocadas no
  `Dockerfile`, no `docker-compose.web.yml` ou no repositório.
- O build continua sendo o mesmo `npm run build` usado pela Vercel.
- Em AWS, o próximo passo é publicar essa imagem no ECR e executar o container
  em ECS/EC2. O banco deve permanecer separado, em PostgreSQL gerenciado.
