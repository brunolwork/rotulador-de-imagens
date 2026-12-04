# Rotulador de Imagens

Aplicação web full stack para **rotulação de imagens com caixas delimitadoras (bounding boxes)**, com exportação do dataset no **formato COCO**, usado no treinamento de modelos de visão computacional.

## Demonstração

![Galeria de imagens](docs/galeria.png)

![Ferramenta de anotação](docs/anotacao.png)
## Funcionalidades

- Upload de várias imagens de uma vez
- Galeria com a contagem de rótulos de cada imagem
- Ferramenta de anotação: clique e arraste sobre a imagem para desenhar uma caixa e dê um nome (rótulo) a ela
- Remoção de rótulos e persistência no banco de dados
- Exportação de todo o dataset em JSON no formato COCO (coordenadas em pixels)

## Tecnologias

| Camada | Tecnologia |
|---|---|
| Front-end | Angular (componentes standalone, signals) |
| Back-end | C# / .NET (Minimal API) |
| Banco de dados | SQL (SQLite via Entity Framework Core) |
| Versionamento | Git |

## Como funciona

As caixas são salvas como **proporção da imagem** (valores de 0 a 1). Assim elas continuam no lugar certo em qualquer tamanho de tela. Na exportação, o front-end lê o tamanho real de cada imagem e converte as proporções para pixels, no formato `bbox: [x, y, largura, altura]` do COCO.

## Como rodar

Requisitos: SDK do .NET (versão compatível com `api/Api.csproj`), Node.js e Angular CLI.

```bash
# 1. API (porta 5175)
cd api
dotnet run

# 2. Front-end (em outro terminal)
cd web
npm install
ng serve
```

Acesse `http://localhost:4200`.

## Endpoints da API

| Método | Rota | Descrição |
|---|---|---|
| POST | `/images` | Envia uma imagem |
| GET | `/images` | Lista imagens com seus rótulos |
| GET | `/images/{id}/annotations` | Lista os rótulos de uma imagem |
| POST | `/images/{id}/annotations` | Cria um rótulo |
| DELETE | `/annotations/{id}` | Remove um rótulo |

## Próximos passos

- Serviço em Python que sugere rótulos automaticamente (pré-rotulação com modelo pré-treinado)
- Autenticação de usuários e projetos separados
- Deploy em nuvem